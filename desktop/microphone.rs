use cpal::{
    Device, FromSample, Sample, SampleFormat, Stream, StreamConfig,
    traits::{DeviceTrait, HostTrait, StreamTrait},
};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    time::{Duration, Instant},
};
use tao::event_loop::EventLoopProxy;

#[derive(Default)]
pub struct Microphone {
    stream: Option<Stream>,
    session: u64,
}

fn inputs() -> Result<Vec<(String, String, Device)>, String> {
    let mut occurrences = HashMap::new();
    let mut result = Vec::new();
    for device in cpal::default_host()
        .input_devices()
        .map_err(|e| e.to_string())?
    {
        let Ok(name) = device.name() else { continue };
        let n = occurrences.entry(name.clone()).or_insert(0);
        *n += 1;
        result.push((format!("win:{n}:{name}"), name, device));
    }
    Ok(result)
}

fn capture<T: cpal::SizedSample + Sample>(
    device: &Device,
    config: &StreamConfig,
    id: u64,
    events: EventLoopProxy<String>,
) -> Result<Stream, String>
where
    f32: FromSample<T>,
{
    let errors = events.clone();
    let mut last = Instant::now();
    let mut energy = 0.0_f64;
    let mut count = 0_usize;
    device
        .build_input_stream(
            config,
            move |data: &[T], _| {
                for sample in data {
                    let x = f64::from(sample.to_sample::<f32>());
                    energy += x * x;
                }
                count += data.len();
                if last.elapsed() >= Duration::from_millis(32) && count > 0 {
                    let rms = (energy / count as f64).sqrt().min(1.0);
                    let _ = events
                        .send_event(format!("mic-event {}", json!({"session":id,"level":rms})));
                    energy = 0.0;
                    count = 0;
                    last = Instant::now();
                }
            },
            move |e| {
                let _ = errors.send_event(format!(
                    "mic-event {}",
                    json!({"session":id,"error":e.to_string()})
                ));
            },
            None,
        )
        .map_err(|e| e.to_string())
}

impl Microphone {
    pub fn stop(&mut self) {
        self.stream = None;
        self.session = 0;
    }

    pub fn accepts(&self, session: u64) -> bool {
        self.session != 0 && self.session == session
    }

    pub fn request(
        &mut self,
        req: &Value,
        proxy: &EventLoopProxy<String>,
    ) -> Result<Value, String> {
        match req["op"].as_str() {
            Some("list") => Ok(Value::Array(
                inputs()?
                    .into_iter()
                    .map(|(id, label, _)| json!({"deviceId":id,"label":label}))
                    .collect(),
            )),
            Some("stop") => {
                self.stop();
                Ok(Value::Null)
            }
            Some("start") => {
                self.stop();
                let id = req["id"]
                    .as_u64()
                    .filter(|id| *id != 0)
                    .ok_or("Invalid microphone request")?;
                let preferred = req["device"].as_str().unwrap_or_default();
                let selected = if preferred.is_empty() {
                    None
                } else {
                    inputs()?
                        .into_iter()
                        .find(|(key, _, _)| key == preferred)
                        .map(|(_, _, d)| d)
                };
                let device = selected
                    .or_else(|| cpal::default_host().default_input_device())
                    .ok_or("No microphone is available")?;
                let format = device.default_input_config().map_err(|e| e.to_string())?;
                let config = format.config();
                let stream = match format.sample_format() {
                    SampleFormat::F32 => capture::<f32>(&device, &config, id, proxy.clone()),
                    SampleFormat::I16 => capture::<i16>(&device, &config, id, proxy.clone()),
                    SampleFormat::I32 => capture::<i32>(&device, &config, id, proxy.clone()),
                    SampleFormat::U16 => capture::<u16>(&device, &config, id, proxy.clone()),
                    other => Err(format!("Unsupported microphone format {other}")),
                }?;
                stream.play().map_err(|e| e.to_string())?;
                self.stream = Some(stream);
                self.session = id;
                Ok(json!(id))
            }
            _ => Err("Unknown microphone request".into()),
        }
    }
}
