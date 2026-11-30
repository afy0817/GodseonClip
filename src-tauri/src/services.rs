//! The Finder service (macOS): 우클릭 → 서비스 (빠른 동작) → "GodseonClip으로 변환" on video files.
//!
//! The bundle's `Info.plist` lists the service (`NSServices`: message `quickConvert`, file types
//! `public.movie` …) and `macos/*.lproj/ServicesMenu.strings` names it per language. macOS starts
//! the app when it is not running and sends the files to the object given to
//! `NSApplication.setServicesProvider` — this one, set at start. Its method only reads the file
//! paths off the pasteboard and hands them on ([`crate::quick`] does the rest). No Finder Sync
//! extension: a service needs no extra target, signing or sandbox.

use objc2::rc::Retained;
use objc2::runtime::{AnyObject, NSObject};
use objc2::{ClassType, DefinedClass, MainThreadMarker, MainThreadOnly, define_class, msg_send};
use objc2_app_kit::{NSApplication, NSPasteboard, NSUpdateDynamicServices};
use objc2_foundation::{NSArray, NSURL};
use std::ffi::c_void;

pub struct Ivars {
    on_files: Box<dyn Fn(Vec<String>)>,
}

define_class!(
    // SAFETY: NSObject has no subclassing requirements, and the class adds no `Drop`.
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "GodseonClipServiceProvider"]
    #[ivars = Ivars]
    struct ServiceProvider;

    impl ServiceProvider {
        /// `NSMessage` "quickConvert" of the Info.plist's service: `-quickConvert:userData:error:`.
        #[unsafe(method(quickConvert:userData:error:))]
        fn quick_convert(&self, pboard: &NSPasteboard, _user_data: *mut AnyObject, _error: *mut c_void) {
            let paths = file_paths(pboard);
            if !paths.is_empty() {
                (self.ivars().on_files)(paths);
            }
        }
    }
);

impl ServiceProvider {
    fn new(mtm: MainThreadMarker, on_files: Box<dyn Fn(Vec<String>)>) -> Retained<Self> {
        let this = Self::alloc(mtm).set_ivars(Ivars { on_files });
        // SAFETY: NSObject's designated initializer.
        unsafe { msg_send![super(this), init] }
    }
}

/// The file paths on the service's pasteboard (one file URL per Finder item).
fn file_paths(pboard: &NSPasteboard) -> Vec<String> {
    let classes = NSArray::from_slice(&[NSURL::class()]);
    // SAFETY: an array of classes that adopt NSPasteboardReading, no options.
    let Some(objects) = (unsafe { pboard.readObjectsForClasses_options(&classes, None) }) else {
        return Vec::new();
    };
    objects
        .iter()
        .filter_map(|o| o.downcast::<NSURL>().ok())
        .filter(|u| u.isFileURL())
        .filter_map(|u| u.path())
        .map(|p| p.to_string())
        .collect()
}

/// Makes this app the provider of its Info.plist service, for the life of the app. `on_files` runs
/// on the main thread with the files of each request. Call it on the main thread at start (the
/// Tauri setup), before the service request that launched the app is delivered.
pub fn install(on_files: impl Fn(Vec<String>) + 'static) {
    let Some(mtm) = MainThreadMarker::new() else { return };
    let provider = ServiceProvider::new(mtm, Box::new(on_files));
    let object: &AnyObject = &provider;
    // SAFETY: an object that answers the Info.plist's NSMessage selector.
    unsafe { NSApplication::sharedApplication(mtm).setServicesProvider(Some(object)) };
    // AppKit does not promise to keep it: it lives as long as the app.
    std::mem::forget(provider);
    // A new or moved app shows in the Services menu without waiting for the next login.
    NSUpdateDynamicServices();
}
