//! Dry-run check of the registration path. Only read calls and the dry-run branch: nothing is sent.
use chrono::{Duration, Local};
use planning_core::{advice, client::{default_sso_script, Client}, planning, settings};

fn main() {
    let mut c = Client::new(default_sso_script()).expect("client");
    let today = Local::now().date_naive();
    let rules = settings::load();
    let adv = advice::gather(&mut c, today, &rules).expect("advice");

    match adv.picks.first() {
        Some(p) => {
            let r = planning::register(&mut c, p.ev.id, None, "dry-run check", false, true).expect("register");
            println!("register dry-run on '{}': ok={} dry_run={} error={:?}", p.ev.title, r.ok, r.dry_run, r.error);
        }
        None => println!("no pick to test"),
    }

    let week = planning::list_events(&mut c, today, today + Duration::days(14)).expect("events");
    if let Some(mine) = week.iter().find(|e| e.registered) {
        let r = planning::unregister(&mut c, mine.id, "dry-run check", true).expect("unregister");
        println!("unregister dry-run on '{}': ok={} dry_run={} error={:?}", mine.title, r.ok, r.dry_run, r.error);
    }
}
