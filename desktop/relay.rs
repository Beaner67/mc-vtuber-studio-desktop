use crate::media::{self, APPEARANCE_LIMIT, BACKGROUND_LIMIT, STATE_LIMIT};
use axum::{
    Json, Router,
    body::Bytes,
    extract::{
        DefaultBodyLimit, Query, Request, State, WebSocketUpgrade,
        ws::{Message, WebSocket},
    },
    http::{HeaderMap, StatusCode, Uri, header},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::get,
};
use include_dir::{Dir, include_dir};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    fs,
    io::{self, Write},
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};
use tokio::sync::{Semaphore, broadcast, watch};

static ASSETS: Dir = include_dir!("$CARGO_MANIFEST_DIR/dist");
type Shared = Arc<Relay>;
type Reply = Result<Json<Value>, StatusCode>;

struct Snapshot {
    state: Value,
    appearance: Value,
    pose: Option<String>,
    background_version: u64,
}

struct Relay {
    directory: PathBuf,
    latest: Mutex<Snapshot>,
    messages: broadcast::Sender<Arc<str>>,
    overlay_count: watch::Sender<usize>,
    controls: Semaphore,
    overlays: Semaphore,
}

fn load_json(path: &Path) -> io::Result<Value> {
    match fs::read(path) {
        Ok(bytes) => Ok(serde_json::from_slice(&bytes)?),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(Value::Null),
        Err(error) => Err(error),
    }
}

fn save_file(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut file = tempfile::NamedTempFile::new_in(path.parent().unwrap())?;
    file.write_all(bytes)?;
    file.persist(path)?;
    Ok(())
}

pub fn router(directory: PathBuf, address: SocketAddr) -> io::Result<Router> {
    fs::create_dir_all(&directory)?;
    let latest = Snapshot {
        state: load_json(&directory.join("state.json"))?,
        appearance: load_json(&directory.join("appearance.json"))?,
        pose: None,
        background_version: 1,
    };
    let relay = Arc::new(Relay {
        directory,
        latest: Mutex::new(latest),
        messages: broadcast::channel(32).0,
        overlay_count: watch::channel(0).0,
        controls: Semaphore::new(2),
        overlays: Semaphore::new(8),
    });
    let app = Router::new()
        .route("/api/health", get(|State(r): State<Shared>| async move {
            Json(json!({"ok":true,"mode":"local-server","overlayCount":*r.overlay_count.borrow()}))
        }))
        .route("/api/config", get(|| async { Json(json!({"mode":"localhost","requireKeys":false,"appVersion":env!("CARGO_PKG_VERSION")})) }))
        .route("/api/state", get(get_state).post(post_state).layer(DefaultBodyLimit::max(STATE_LIMIT)))
        .route("/api/appearance", get(get_appearance).post(post_appearance).layer(DefaultBodyLimit::max(APPEARANCE_LIMIT)))
        .route("/api/background", get(get_background).post(post_background).delete(delete_background)
            .layer(DefaultBodyLimit::max(BACKGROUND_LIMIT)))
        .route("/ws", get(websocket))
        .fallback(get(asset))
        .with_state(relay)
        .layer(middleware::from_fn(move |req: Request, next: Next| async move {
            if !local_headers(req.headers(), address) { return StatusCode::FORBIDDEN.into_response(); }
            let mut response = next.run(req).await;
            for (name, value) in [("x-content-type-options","nosniff"),("referrer-policy","no-referrer"),("cache-control","no-store")] {
                response.headers_mut().insert(name, value.parse().unwrap());
            }
            response
        }));
    Ok(app)
}

fn local_headers(headers: &HeaderMap, address: SocketAddr) -> bool {
    let allowed = [address.to_string(), format!("localhost:{}", address.port())];
    let host = headers.get(header::HOST).and_then(|v| v.to_str().ok());
    host.is_some_and(|host| allowed.iter().any(|name| name == host))
        && headers.get(header::ORIGIN).is_none_or(|origin| {
            origin
                .to_str()
                .is_ok_and(|v| v.strip_prefix("http://") == host)
        })
        && !headers.keys().any(|k| {
            k.as_str().starts_with("x-forwarded-")
                || matches!(
                    k.as_str(),
                    "forwarded" | "via" | "cf-connecting-ip" | "true-client-ip"
                )
        })
}

async fn asset(uri: Uri) -> Response {
    let path = match uri.path() {
        "/" | "/overlay" => "index.html",
        path => path.trim_start_matches('/'),
    };
    let Some(file) = ASSETS.get_file(path) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let mime = match path.rsplit('.').next() {
        Some("html") => "text/html; charset=utf-8",
        Some("js") => "text/javascript",
        Some("css") => "text/css",
        Some("woff2") => "font/woff2",
        Some("woff") => "font/woff",
        Some("png") => "image/png",
        Some("svg") => "image/svg+xml",
        Some("wasm") => "application/wasm",
        _ => "application/octet-stream",
    };
    ([(header::CONTENT_TYPE, mime)], file.contents()).into_response()
}

async fn get_state(State(r): State<Shared>) -> Json<Value> {
    Json(json!({"state":r.latest.lock().unwrap().state}))
}

async fn get_appearance(State(r): State<Shared>) -> Json<Value> {
    Json(json!({"appearance":r.latest.lock().unwrap().appearance}))
}

fn update(r: &Relay, name: &str, value: Value) -> Reply {
    if !value.is_object() || (name == "appearance" && !media::valid_appearance(&value)) {
        return Err(StatusCode::BAD_REQUEST);
    }
    let mut latest = r.latest.lock().unwrap();
    let slot = if name == "state" {
        &mut latest.state
    } else {
        &mut latest.appearance
    };
    if *slot != value {
        save_file(
            &r.directory.join(format!("{name}.json")),
            value.to_string().as_bytes(),
        )
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
        let _ = r
            .messages
            .send(json!({"type":name,(name):value}).to_string().into());
        *slot = value;
        if name == "appearance" {
            latest.pose = None;
        }
    }
    Ok(Json(json!({"ok":true})))
}

async fn post_state(State(r): State<Shared>, Json(value): Json<Value>) -> Reply {
    update(&r, "state", value)
}
async fn post_appearance(State(r): State<Shared>, Json(value): Json<Value>) -> Reply {
    update(&r, "appearance", value)
}

async fn get_background(State(r): State<Shared>) -> Response {
    match fs::read(r.directory.join("background.bin")) {
        Ok(bytes) => {
            let Some(mime) = media::background_type(&bytes) else {
                return StatusCode::UNSUPPORTED_MEDIA_TYPE.into_response();
            };
            let kind = if mime.starts_with("video/") {
                "video"
            } else {
                "image"
            };
            ([("content-type", mime), ("x-bg-kind", kind)], bytes).into_response()
        }
        Err(e) if e.kind() == io::ErrorKind::NotFound => StatusCode::NOT_FOUND.into_response(),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

async fn post_background(State(r): State<Shared>, bytes: Bytes) -> Reply {
    let mime = media::background_type(&bytes).ok_or(StatusCode::UNSUPPORTED_MEDIA_TYPE)?;
    let kind = if mime.starts_with("video/") {
        "video"
    } else {
        "image"
    };
    let mut latest = r.latest.lock().unwrap();
    save_file(&r.directory.join("background.bin"), &bytes)
        .map_err(|_| StatusCode::INTERNAL_SERVER_ERROR)?;
    latest.background_version += 1;
    let version = latest.background_version;
    let _ = r.messages.send(
        json!({"type":"background-updated","version":version,"kind":kind})
            .to_string()
            .into(),
    );
    Ok(Json(json!({"ok":true,"version":version,"kind":kind})))
}

async fn delete_background(State(r): State<Shared>) -> Reply {
    let mut latest = r.latest.lock().unwrap();
    match fs::remove_file(r.directory.join("background.bin")) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => {
            return Err(StatusCode::INTERNAL_SERVER_ERROR);
        }
        _ => {}
    }
    latest.background_version += 1;
    let _ = r.messages.send(
        json!({"type":"background-cleared","version":latest.background_version})
            .to_string()
            .into(),
    );
    Ok(Json(json!({"ok":true})))
}

async fn websocket(
    State(r): State<Shared>,
    Query(query): Query<HashMap<String, String>>,
    ws: WebSocketUpgrade,
) -> Response {
    let control = query.get("role").is_some_and(|role| role == "control");
    ws.max_message_size(256 * 1024)
        .max_frame_size(256 * 1024)
        .on_upgrade(move |socket| async move {
            let slots = if control { &r.controls } else { &r.overlays };
            let Ok(_permit) = slots.try_acquire() else {
                let mut socket = socket;
                let _ = socket
                    .send(Message::Close(Some(axum::extract::ws::CloseFrame {
                        code: 4029,
                        reason: "Connection limit reached".into(),
                    })))
                    .await;
                return;
            };
            if control {
                controller(socket, &r).await;
            } else {
                r.overlay_count.send_modify(|n| *n += 1);
                overlay(socket, &r).await;
                r.overlay_count.send_modify(|n| *n -= 1);
            }
        })
}

async fn controller(mut socket: WebSocket, r: &Relay) {
    let mut count = r.overlay_count.subscribe();
    count.mark_changed();
    let mut window = std::time::Instant::now();
    let mut received = 0;
    loop {
        tokio::select! {
            _ = count.changed() => {
                let msg = json!({"type":"overlay-count","count":*count.borrow_and_update()});
                if socket.send(Message::Text(msg.to_string().into())).await.is_err() { break; }
            }
            msg = socket.recv() => match msg {
                Some(Ok(Message::Text(raw))) => {
                    if window.elapsed().as_secs() >= 1 { window = std::time::Instant::now(); received = 0; }
                    received += 1;
                    if received > 90 { continue; }
                    let Ok(mut value) = serde_json::from_str::<Value>(&raw) else { continue };
                    match value["type"].as_str() {
                        Some("pose") if raw.len() <= 16 * 1024 => {
                            let mut latest = r.latest.lock().unwrap();
                            latest.pose = Some(raw.to_string());
                            let _ = r.messages.send(raw.as_str().into());
                        }
                        Some("state") => { let _ = update(r, "state", value["state"].take()); }
                        Some("appearance") => { let _ = update(r, "appearance", value["appearance"].take()); }
                        _ => {}
                    }
                }
                None | Some(Err(_) | Ok(Message::Close(_))) => break,
                _ => {}
            }
        }
    }
}

async fn overlay(mut socket: WebSocket, r: &Relay) {
    let (mut messages, initial) = {
        let latest = r.latest.lock().unwrap();
        let mut initial = Vec::new();
        for (key, value) in [("state", &latest.state), ("appearance", &latest.appearance)] {
            if !value.is_null() {
                initial.push(json!({"type":key,(key):value}).to_string());
            }
        }
        initial.extend(latest.pose.iter().cloned());
        (r.messages.subscribe(), initial)
    };
    for msg in initial {
        if socket.send(Message::Text(msg.into())).await.is_err() {
            return;
        }
    }
    loop {
        tokio::select! {
            msg = messages.recv() => {
                let Ok(msg) = msg else { break };
                if socket.send(Message::Text(msg.to_string().into())).await.is_err() { break; }
            }
            msg = socket.recv() => {
                if matches!(msg, None | Some(Err(_) | Ok(Message::Close(_)))) { break; }
            }
        }
    }
}
