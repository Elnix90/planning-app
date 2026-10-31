//! Read-only smoke test against my.epitech.eu. Never calls a write.
use chrono::{Duration, Local, NaiveDate};
use planning_core::{advice, client::Client, planning, settings};

fn main() {
    let sso = dirs::home_dir().unwrap().join("epiplan/epilogin.py");
    let mut c = Client::new(sso).expect("client");
    let p = planning::profile(&mut c).expect("profile");
    println!("profile: {} {} · {} · S{}", p["firstname"], p["lastname"], p["cursus"], p["semester"]);

    let today: NaiveDate = Local::now().date_naive();
    let week = planning::list_events(&mut c, today, today + Duration::days(7)).expect("events");
    let mine = week.iter().filter(|e| e.registered).count();
    println!("this week: {} events, {} registered", week.len(), mine);
    for e in week.iter().take(3) {
        println!("  {} {}-{} {}", e.start, &e.start[11..16], &e.end[11..16], e.title);
    }

    let modules = planning::modules(&mut c).expect("modules");
    println!("modules: {} total, {} not registered", modules.len(), modules.iter().filter(|m| !m.registered).count());

    let s = settings::load();
    let adv = advice::gather(&mut c, today, &s).expect("advice");
    println!("advice: {} picks, skipped {:?}", adv.picks.len(), adv.skipped.iter().map(|k| (&k.reason, k.count)).collect::<Vec<_>>());
    if let Some(top) = adv.picks.first() {
        println!("  top pick: {} · {:?}", top.ev.title, top.reasons);
    }
}
