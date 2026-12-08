//! Tâches de fond (installation du headless, téléchargement des mods...) et leur progression.

use serde::Serialize;
use std::sync::Mutex;

use crate::state::now;

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum JobStatus {
    Running,
    Done,
    Error,
}

#[derive(Clone, Debug, Serialize)]
pub struct Job {
    pub id: u64,
    pub kind: String,
    pub title: String,
    pub status: JobStatus,
    /// Progression entre 0 et 1, si elle est connue.
    pub progress: Option<f32>,
    pub message: String,
    pub started_at: u64,
    pub finished_at: Option<u64>,
}

#[derive(Default)]
pub struct Jobs {
    list: Mutex<Vec<Job>>,
    next: Mutex<u64>,
}

const KEEP: usize = 50;

impl Jobs {
    pub fn start(&self, kind: &str, title: impl Into<String>) -> u64 {
        let id = {
            let mut n = self.next.lock().unwrap();
            *n += 1;
            *n
        };
        let mut list = self.list.lock().unwrap();
        list.push(Job {
            id,
            kind: kind.into(),
            title: title.into(),
            status: JobStatus::Running,
            progress: None,
            message: String::new(),
            started_at: now(),
            finished_at: None,
        });
        let excess = list.len().saturating_sub(KEEP);
        list.drain(..excess);
        id
    }

    fn with(&self, id: u64, f: impl FnOnce(&mut Job)) {
        if let Some(j) = self.list.lock().unwrap().iter_mut().find(|j| j.id == id) {
            f(j);
        }
    }

    pub fn progress(&self, id: u64, progress: Option<f32>, message: impl Into<String>) {
        let message = message.into();
        self.with(id, |j| {
            j.progress = progress;
            j.message = message;
        });
    }

    pub fn finish(&self, id: u64, result: &anyhow::Result<()>) {
        self.with(id, |j| {
            j.finished_at = Some(now());
            match result {
                Ok(()) => {
                    j.status = JobStatus::Done;
                    j.progress = Some(1.0);
                }
                Err(e) => {
                    j.status = JobStatus::Error;
                    j.message = format!("{e:#}");
                }
            }
        });
    }

    pub fn list(&self) -> Vec<Job> {
        let mut v = self.list.lock().unwrap().clone();
        v.reverse();
        v
    }

    /// Une tâche du même type est-elle en cours ?
    pub fn running(&self, kind: &str) -> bool {
        self.list.lock().unwrap().iter().any(|j| j.kind == kind && j.status == JobStatus::Running)
    }
}
