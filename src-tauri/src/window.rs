//! The main window. On macOS it is a sheet of the system's glass, with the page drawn on it without a background.

use tauri::{App, WebviewWindowBuilder};

pub fn open(app: &App) -> tauri::Result<()> {
    let builder = WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?;
    #[cfg(target_os = "macos")]
    return open_glass(builder);
    #[cfg(not(target_os = "macos"))]
    builder.build().map(drop)
}

#[cfg(target_os = "macos")]
fn open_glass(builder: WebviewWindowBuilder<'_, tauri::Wry, App>) -> tauri::Result<()> {
    use block2::RcBlock;
    use objc2::{msg_send, rc::Retained, runtime::NSObjectProtocol, sel, MainThreadMarker};
    use objc2_app_kit::{
        NSTitlebarSeparatorStyle, NSToolbar, NSWindow, NSWindowDidExitFullScreenNotification,
        NSWindowToolbarStyle, NSWindowWillEnterFullScreenNotification,
    };
    use objc2_foundation::NSNotificationCenter;
    use objc2_web_kit::WKWebViewConfiguration;
    use tauri::window::{Effect, EffectsBuilder};

    let main_thread = MainThreadMarker::new().expect("Tauri runs setup on the main thread");
    let configuration = unsafe { WKWebViewConfiguration::new(main_thread) };
    let preferences = unsafe { configuration.preferences() };
    // Private API: only with it may the page use the system's glass; a macOS without it leaves the page its own blur.
    if preferences.respondsToSelector(sel!(_setUseSystemAppearance:)) {
        let _: () = unsafe { msg_send![&*preferences, _setUseSystemAppearance: true] };
    }

    // macOS 15 and older have no Liquid Glass and take the second effect.
    let glass = EffectsBuilder::new()
        .effect(Effect::LiquidGlassRegular)
        .effect(Effect::UnderWindowBackground)
        .build();
    let window = builder
        .transparent(true)
        .effects(glass)
        .with_webview_configuration(configuration)
        .build()?;
    let window: Retained<NSWindow> = unsafe { Retained::retain(window.ns_window()?.cast()) }
        .expect("a built window is not null");

    // An empty toolbar gives the window its large corners, and the traffic lights the place the sidebar leaves for them.
    let toolbar = NSToolbar::new(main_thread);
    window.setToolbarStyle(NSWindowToolbarStyle::Unified);
    window.setTitlebarSeparatorStyle(NSTitlebarSeparatorStyle::None);
    window.setToolbar(Some(&toolbar));
    // In full screen macOS would draw the toolbar as a strip over the page.
    let changes = [
        (unsafe { NSWindowWillEnterFullScreenNotification }, None),
        (
            unsafe { NSWindowDidExitFullScreenNotification },
            Some(toolbar),
        ),
    ];
    for (name, toolbar) in changes {
        let target = window.clone();
        let apply = RcBlock::new(move |_| target.setToolbar(toolbar.as_deref()));
        // The notification center keeps the observer for as long as the app runs.
        unsafe {
            NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
                Some(name),
                Some(window.as_ref()),
                None,
                &apply,
            )
        };
    }
    Ok(())
}
