#![cfg_attr(windows, windows_subsystem = "windows")]
mod media;
#[cfg(windows)]
mod microphone;
mod relay;

use std::{env, io, path::PathBuf};
use tokio::net::TcpListener;

fn main() {
    if let Err(error) = run() {
        eprintln!("{error}");
        #[cfg(windows)]
        if !env::args().any(|arg| arg == "--relay") {
            use windows_sys::Win32::UI::WindowsAndMessaging::{MB_ICONERROR, MessageBoxW};
            let message: Vec<_> = format!("Could not open the studio.\n\n{error}\0")
                .encode_utf16()
                .collect();
            let title: Vec<_> = "MC VTuber Studio\0".encode_utf16().collect();
            unsafe {
                MessageBoxW(
                    std::ptr::null_mut(),
                    message.as_ptr(),
                    title.as_ptr(),
                    MB_ICONERROR,
                );
            }
        }
        std::process::exit(1);
    }
}

fn run() -> Result<(), Box<dyn std::error::Error>> {
    let directory = relay_directory()?;
    #[cfg(unix)]
    if env::args().any(|arg| arg == "--parent-stdin") {
        // The desktop window owns this pipe. EOF also cleans up after an unexpected exit.
        std::thread::spawn(|| {
            let _ = io::copy(&mut io::stdin().lock(), &mut io::sink());
            std::process::exit(0);
        });
    }
    let port = env::var("PORT")
        .unwrap_or_else(|_| "8417".into())
        .parse::<u16>()
        .map_err(|_| io::Error::other("PORT must be a number between 0 and 65535."))?;
    let runtime = tokio::runtime::Runtime::new()?;
    let listener = runtime
        .block_on(TcpListener::bind(("127.0.0.1", port)))
        .map_err(|e| {
            io::Error::new(
                e.kind(),
                format!("Could not start the local relay on port {port}. {e}"),
            )
        })?;
    let address = listener.local_addr()?;
    #[cfg(windows)]
    let geometry = directory.join("window.json");
    let app = relay::router(directory, address)?;
    println!("Studio: http://{address}/");
    println!("OBS Browser Source: http://{address}/overlay");
    let serve = async move { axum::serve(listener, app).await };
    #[cfg(windows)]
    if !env::args().any(|arg| arg == "--relay") {
        use tao::{
            dpi::{LogicalSize, PhysicalPosition, PhysicalSize},
            event::{Event, WindowEvent},
            event_loop::{ControlFlow, EventLoopBuilder},
            platform::windows::{IconExtWindows, WindowBuilderExtWindows},
            window::{Icon, WindowBuilder},
        };
        use wry::{WebContext, WebViewBuilder, WebViewBuilderExtWindows};
        runtime.spawn(serve);
        let events = EventLoopBuilder::<String>::with_user_event().build();
        let proxy = events.create_proxy();
        let window = WindowBuilder::new()
            .with_title("MC VTuber Studio")
            .with_window_icon(Icon::from_resource(1, Some(PhysicalSize::new(32, 32))).ok())
            .with_taskbar_icon(Icon::from_resource(1, Some(PhysicalSize::new(64, 64))).ok())
            .with_decorations(false)
            .with_visible(false)
            .with_drag_and_drop(false)
            .with_min_inner_size(LogicalSize::new(1100., 700.))
            .with_inner_size(LogicalSize::new(1440., 900.))
            .build(&events)?;
        let profile = PathBuf::from(
            env::var_os("LOCALAPPDATA")
                .ok_or_else(|| io::Error::other("Missing local app data directory"))?,
        )
        .join("MC VTuber Studio")
        .join("WebView");
        let saved = std::fs::read(&geometry)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok());
        if let Some(s) = &saved {
            if let (Some(x), Some(y), Some(w), Some(h)) = (
                s["x"].as_i64(),
                s["y"].as_i64(),
                s["w"].as_u64(),
                s["h"].as_u64(),
            ) {
                if window.available_monitors().any(|monitor| {
                    let p = monitor.position();
                    let size = monitor.size();
                    x >= p.x as i64
                        && y >= p.y as i64
                        && x + 96 < i64::from(p.x) + i64::from(size.width)
                        && y + 36 < i64::from(p.y) + i64::from(size.height)
                }) {
                    window.set_outer_position(PhysicalPosition::new(x as i32, y as i32));
                    window.set_inner_size(PhysicalSize::new(
                        w.min(16384) as u32,
                        h.min(16384) as u32,
                    ));
                }
            }
            window.set_maximized(s["maximized"].as_bool() == Some(true));
        }
        let mut normal_geometry = saved.unwrap_or_else(|| serde_json::json!({}));
        let mut context = WebContext::new(Some(profile));
        let url = format!("http://{address}/");
        let allowed = url.clone();
        let loaded = events.create_proxy();
        let mic_events = events.create_proxy();
        let mut microphone = microphone::Microphone::default();
        let view = WebViewBuilder::new_with_web_context(&mut context)
            .with_url(&url)
            .with_on_page_load_handler(move |event, _| {
                if matches!(event, wry::PageLoadEvent::Started) { let _ = loaded.send_event("mic-stop".into()); }
                if matches!(event, wry::PageLoadEvent::Finished) {
                    let _ = loaded.send_event("show".into());
                }
            })
            .with_default_context_menus(false)
            .with_hotkeys_zoom(true)
            .with_browser_accelerator_keys(false)
            .with_ipc_handler(move |request| {
                if request.uri().scheme_str() == Some("http")
                    && request
                        .uri()
                        .authority()
                        .is_some_and(|host| host.as_str() == address.to_string())
                    && request.uri().path() == "/"
                {
                    let message = request.body();
                    if matches!(message.as_str(), "minimize" | "maximize" | "drag" | "close") || message.starts_with("mic-request ") {
                        let _ = proxy.send_event(message.clone());
                    }
                }
            })
            .with_navigation_handler(move |target| target.starts_with(&allowed))
            .with_new_window_req_handler(|_, _| wry::NewWindowResponse::Deny)
            .build(&window)?;
        events.run(move |event, _, flow| {
            let _keep_alive = (&runtime, &window, &view, &context);
            *flow = ControlFlow::Wait;
            let close = match event {
                Event::UserEvent(command) => match command.as_str() {
                    "mic-stop" => {microphone.stop(); false}
                    msg if msg.starts_with("mic-request ") => {
                        if let Ok(req) = serde_json::from_str::<serde_json::Value>(&msg[12..]) {
                            let reply = match microphone.request(&req,&mic_events) {
                                Ok(value) => serde_json::json!({"id":req["id"],"value":value}),
                                Err(error) => serde_json::json!({"id":req["id"],"error":error}),
                            };
                            let _ = view.evaluate_script(&format!("window.dispatchEvent(new CustomEvent('studio-mic',{{detail:{reply}}}))"));
                        }
                        false
                    }
                    msg if msg.starts_with("mic-event ") => {
                        if let Ok(data) = serde_json::from_str::<serde_json::Value>(&msg[10..]) {
                            if microphone.accepts(data["session"].as_u64().unwrap_or_default()) {
                                if data["error"].is_string() { microphone.stop(); }
                                let _ = view.evaluate_script(&format!("window.dispatchEvent(new CustomEvent('studio-mic',{{detail:{data}}}))"));
                            }
                        }
                        false
                    }
                    "show" => {window.set_visible(true); false}
                    "minimize" => {window.set_minimized(true); false}
                    "maximize" => {window.set_maximized(!window.is_maximized()); false}
                    "drag" => {let _ = window.drag_window(); false}
                    "close" => true,
                    _ => false,
                },
                Event::WindowEvent {event:WindowEvent::Resized(_) | WindowEvent::Moved(_),..} => {
                    if !window.is_minimized() && !window.is_maximized() {
                        if let Ok(pos)=window.outer_position() {
                            let size=window.inner_size();
                            normal_geometry=serde_json::json!({"x":pos.x,"y":pos.y,"w":size.width,"h":size.height});
                        }
                    }
                    false
                }
                Event::WindowEvent {event:WindowEvent::CloseRequested,..} => true,
                _ => false,
            };
            if close {
                normal_geometry["maximized"]=window.is_maximized().into();
                if let Err(error)=std::fs::write(&geometry,normal_geometry.to_string()) {eprintln!("Could not save window position: {error}");}
                *flow=ControlFlow::Exit;
            }
        });
    }
    runtime.block_on(serve)?;
    Ok(())
}

fn relay_directory() -> io::Result<PathBuf> {
    if let Some(dir) = env::var_os("DATA_DIR") {
        return Ok(PathBuf::from(dir));
    }
    #[cfg(windows)]
    let root = env::var_os("LOCALAPPDATA").map(PathBuf::from);
    #[cfg(target_os = "macos")]
    let root = env::var_os("HOME").map(|p| PathBuf::from(p).join("Library/Application Support"));
    #[cfg(target_os = "linux")]
    let root = env::var_os("XDG_DATA_HOME").map(PathBuf::from).filter(|p| p.is_absolute())
        .or_else(|| env::var_os("HOME").map(|p| PathBuf::from(p).join(".local/share")));
    Ok(root.ok_or_else(|| io::Error::other("Set DATA_DIR to the studio data folder."))?
        .join("MC VTuber Studio").join("relay"))
}
