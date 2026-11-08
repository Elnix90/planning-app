//! Runs independent API calls side by side, with a cap so my.epitech.eu is not flooded.

use std::panic::resume_unwind;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::thread;

/// How many requests the app sends at once at most (the usual limit of a browser per site).
pub const MAX_PARALLEL: usize = 6;

/// `f` applied to every item with at most `workers` threads. Results come back in the order of
/// `items`. A panic in `f` is passed on to the caller, as if `f` had run on its thread.
pub fn parallel<T: Sync, R: Send>(items: &[T], workers: usize, f: impl Fn(&T) -> R + Sync) -> Vec<R> {
    let next = AtomicUsize::new(0);
    let mut out: Vec<Option<R>> = items.iter().map(|_| None).collect();
    thread::scope(|s| {
        let handles: Vec<_> = (0..workers.clamp(1, items.len().max(1)))
            .map(|_| {
                s.spawn(|| {
                    let mut done = vec![];
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        let Some(item) = items.get(i) else { break };
                        done.push((i, f(item)));
                    }
                    done
                })
            })
            .collect();
        for h in handles {
            for (i, r) in h.join().unwrap_or_else(|p| resume_unwind(p)) {
                out[i] = Some(r);
            }
        }
    });
    out.into_iter().flatten().collect()
}

/// `a` and `b` at the same time.
pub fn both<A: Send, B: Send>(a: impl FnOnce() -> A + Send, b: impl FnOnce() -> B) -> (A, B) {
    thread::scope(|s| {
        let a = s.spawn(a);
        let b = b();
        (a.join().unwrap_or_else(|p| resume_unwind(p)), b)
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn keeps_the_order_and_never_exceeds_the_cap() {
        let (running, peak) = (AtomicUsize::new(0), AtomicUsize::new(0));
        let items: Vec<u64> = (0..30).collect();
        let out = parallel(&items, 4, |&i| {
            let now = running.fetch_add(1, Ordering::SeqCst) + 1;
            peak.fetch_max(now, Ordering::SeqCst);
            thread::sleep(Duration::from_millis(5));
            running.fetch_sub(1, Ordering::SeqCst);
            i * 2
        });
        assert_eq!(out, items.iter().map(|i| i * 2).collect::<Vec<_>>());
        let peak = peak.load(Ordering::SeqCst);
        assert!(peak <= 4, "{peak} calls at once");
        assert!(peak > 1, "the calls ran one by one");
    }

    #[test]
    fn handles_empty_lists_and_runs_both_sides() {
        assert!(parallel(&[] as &[u8], 6, |_| 1).is_empty());
        assert_eq!(both(|| 1, || "b"), (1, "b"));
    }
}
