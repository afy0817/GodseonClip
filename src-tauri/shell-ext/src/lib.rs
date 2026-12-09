// Windows 11 Explorer IExplorerCommand COM shell extension for Godseon Clip (MSIX).
// Exposed via AppxManifest.xml <com:SurrogateServer> and <desktop4:FileExplorerContextMenus>.

pub mod logic;

#[cfg(target_os = "windows")]
mod com_impl {
    use std::ffi::c_void;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicI32, AtomicUsize, Ordering};

    use windows::Win32::Foundation::{
        CLASS_E_CLASSNOTAVAILABLE, CLASS_E_NOAGGREGATION, CloseHandle, E_INVALIDARG, E_NOTIMPL, E_OUTOFMEMORY,
        E_POINTER, HINSTANCE, HMODULE, MAX_PATH, S_FALSE, S_OK,
    };
    use windows::Win32::Globalization::GetUserDefaultUILanguage;
    use windows::Win32::System::Com::{CoTaskMemAlloc, CoTaskMemFree, IBindCtx, IClassFactory, IClassFactory_Impl};
    use windows::Win32::System::LibraryLoader::GetModuleFileNameW;
    use windows::Win32::System::SystemServices::DLL_PROCESS_ATTACH;
    use windows::Win32::System::Threading::{
        CreateProcessW, PROCESS_CREATION_FLAGS, PROCESS_INFORMATION, STARTUPINFOW,
    };
    use windows::Win32::UI::Shell::{
        ECF_DEFAULT, ECF_HASSUBCOMMANDS, ECS_ENABLED, ECS_HIDDEN, IEnumExplorerCommand, IEnumExplorerCommand_Impl,
        IExplorerCommand, IExplorerCommand_Impl, IShellItemArray, SIGDN_FILESYSPATH,
    };
    use windows_core::{BOOL, Error, GUID, HRESULT, IUnknown, Interface, PWSTR, Ref, Result, implement};

    use crate::logic::{MenuAction, build_command_line, is_supported_video_path, root_title};

    const CLSID_ROOT_MENU: GUID = GUID::from_u128(0x9f6c2b54_4c9e_4b8a_9e6d_1a5c8d3e4f12);
    const CANONICAL_CONVERT: GUID = GUID::from_u128(0x9f6c2b54_4c9e_4b8a_9e6d_1a5c8d3e4f13);
    const CANONICAL_OPEN: GUID = GUID::from_u128(0x9f6c2b54_4c9e_4b8a_9e6d_1a5c8d3e4f14);

    static MODULE_HANDLE: AtomicUsize = AtomicUsize::new(0);
    static ACTIVE_OBJECTS: AtomicI32 = AtomicI32::new(0);

    struct ObjectCounter;
    impl ObjectCounter {
        fn new() -> Self {
            ACTIVE_OBJECTS.fetch_add(1, Ordering::AcqRel);
            Self
        }
    }
    impl Drop for ObjectCounter {
        fn drop(&mut self) {
            ACTIVE_OBJECTS.fetch_sub(1, Ordering::AcqRel);
        }
    }

    fn is_korean_ui() -> bool {
        let lang_id = unsafe { GetUserDefaultUILanguage() };
        (lang_id & 0x03FF) == 0x0012
    }

    fn alloc_co_task_wide(text: &str) -> Result<PWSTR> {
        let wide: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let bytes = wide.len() * std::mem::size_of::<u16>();
        let ptr = unsafe { CoTaskMemAlloc(bytes) } as *mut u16;
        if ptr.is_null() {
            return Err(Error::from(E_OUTOFMEMORY));
        }
        unsafe {
            std::ptr::copy_nonoverlapping(wide.as_ptr(), ptr, wide.len());
        }
        Ok(PWSTR(ptr))
    }

    fn app_exe_path() -> Result<PathBuf> {
        let handle = MODULE_HANDLE.load(Ordering::Acquire);
        if handle == 0 {
            return Err(Error::from(E_POINTER));
        }
        let mut buf = vec![0u16; (MAX_PATH as usize) * 4];
        let len = unsafe { GetModuleFileNameW(Some(HMODULE(handle as *mut c_void)), &mut buf) } as usize;
        if len == 0 || len >= buf.len() {
            return Err(Error::from_thread());
        }
        let dll_path = PathBuf::from(String::from_utf16_lossy(&buf[..len]));
        let dir = dll_path.parent().ok_or_else(|| Error::from(E_POINTER))?;
        Ok(dir.join("GodseonClip.exe"))
    }

    fn icon_spec() -> Result<PWSTR> {
        let exe = app_exe_path()?;
        alloc_co_task_wide(&format!("{},0", exe.to_string_lossy()))
    }

    fn extract_paths(items: &Ref<IShellItemArray>) -> Vec<String> {
        let Some(array) = items.as_ref() else {
            return Vec::new();
        };
        let count = unsafe { array.GetCount().unwrap_or(0) };
        let mut paths = Vec::with_capacity(count as usize);
        for index in 0..count {
            let Ok(item) = (unsafe { array.GetItemAt(index) }) else {
                continue;
            };
            let Ok(raw) = (unsafe { item.GetDisplayName(SIGDN_FILESYSPATH) }) else {
                continue;
            };
            if let Ok(path) = unsafe { raw.to_string() } {
                paths.push(path);
            }
            unsafe { CoTaskMemFree(Some(raw.0 as *const c_void)) };
        }
        paths
    }

    fn has_any_supported_target(items: &Ref<IShellItemArray>) -> bool {
        let paths = extract_paths(items);
        if paths.is_empty() {
            return true;
        }
        paths.iter().any(|p| std::path::Path::new(p).is_dir() || is_supported_video_path(p))
    }

    fn launch_app(action: MenuAction, paths: &[String]) -> Result<()> {
        let exe = app_exe_path()?;
        let exe_str = exe.to_string_lossy().into_owned();
        let Some(cmd_line) = build_command_line(&exe_str, action, paths) else {
            return Ok(());
        };
        let mut cmd_wide: Vec<u16> = cmd_line.encode_utf16().chain(std::iter::once(0)).collect();
        let si = STARTUPINFOW {
            cb: std::mem::size_of::<STARTUPINFOW>() as u32,
            ..Default::default()
        };
        let mut pi = PROCESS_INFORMATION::default();
        unsafe {
            CreateProcessW(
                None,
                Some(PWSTR(cmd_wide.as_mut_ptr())),
                None,
                None,
                false,
                PROCESS_CREATION_FLAGS(0),
                None,
                None,
                &si,
                &mut pi,
            )?;
            if !pi.hThread.is_invalid() {
                let _ = CloseHandle(pi.hThread);
            }
            if !pi.hProcess.is_invalid() {
                let _ = CloseHandle(pi.hProcess);
            }
        }
        Ok(())
    }

    #[implement(IExplorerCommand)]
    struct ActionCommand {
        action: MenuAction,
        _counter: ObjectCounter,
    }

    impl ActionCommand {
        fn new(action: MenuAction) -> Self {
            Self {
                action,
                _counter: ObjectCounter::new(),
            }
        }
    }

    impl IExplorerCommand_Impl for ActionCommand_Impl {
        fn GetTitle(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            alloc_co_task_wide(self.action.title(is_korean_ui()))
        }

        fn GetIcon(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            icon_spec()
        }

        fn GetToolTip(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            Err(Error::from(E_NOTIMPL))
        }

        fn GetCanonicalName(&self) -> Result<GUID> {
            Ok(match self.action {
                MenuAction::Convert => CANONICAL_CONVERT,
                MenuAction::Open => CANONICAL_OPEN,
            })
        }

        fn GetState(&self, psiitemarray: Ref<IShellItemArray>, _foktobeslow: BOOL) -> Result<u32> {
            if has_any_supported_target(&psiitemarray) {
                Ok(ECS_ENABLED.0 as u32)
            } else {
                Ok(ECS_HIDDEN.0 as u32)
            }
        }

        fn Invoke(&self, psiitemarray: Ref<IShellItemArray>, _pbc: Ref<IBindCtx>) -> Result<()> {
            let paths = extract_paths(&psiitemarray);
            launch_app(self.action, &paths)
        }

        fn GetFlags(&self) -> Result<u32> {
            Ok(ECF_DEFAULT.0 as u32)
        }

        fn EnumSubCommands(&self) -> Result<IEnumExplorerCommand> {
            Err(Error::from(E_NOTIMPL))
        }
    }

    #[implement(IEnumExplorerCommand)]
    struct SubCommandEnum {
        commands: [IExplorerCommand; 2],
        index: AtomicUsize,
        _counter: ObjectCounter,
    }

    impl SubCommandEnum {
        fn new() -> Self {
            Self {
                commands: [
                    ActionCommand::new(MenuAction::Convert).into(),
                    ActionCommand::new(MenuAction::Open).into(),
                ],
                index: AtomicUsize::new(0),
                _counter: ObjectCounter::new(),
            }
        }
    }

    impl IEnumExplorerCommand_Impl for SubCommandEnum_Impl {
        fn Next(
            &self,
            celt: u32,
            puicommand: *mut Option<IExplorerCommand>,
            pceltfetched: *mut u32,
        ) -> HRESULT {
            if puicommand.is_null() {
                return E_POINTER;
            }
            let mut fetched = 0u32;
            while fetched < celt {
                let idx = self.index.load(Ordering::Acquire);
                if idx >= self.commands.len() {
                    break;
                }
                if self
                    .index
                    .compare_exchange(idx, idx + 1, Ordering::AcqRel, Ordering::Acquire)
                    .is_ok()
                {
                    unsafe {
                        puicommand
                            .add(fetched as usize)
                            .write(Some(self.commands[idx].clone()));
                    }
                    fetched += 1;
                }
            }
            if !pceltfetched.is_null() {
                unsafe { *pceltfetched = fetched };
            }
            if fetched == celt { S_OK } else { S_FALSE }
        }

        fn Skip(&self, celt: u32) -> Result<()> {
            let next = self
                .index
                .load(Ordering::Acquire)
                .saturating_add(celt as usize)
                .min(self.commands.len());
            self.index.store(next, Ordering::Release);
            Ok(())
        }

        fn Reset(&self) -> Result<()> {
            self.index.store(0, Ordering::Release);
            Ok(())
        }

        fn Clone(&self) -> Result<IEnumExplorerCommand> {
            let cloned = SubCommandEnum::new();
            cloned.index.store(self.index.load(Ordering::Acquire), Ordering::Release);
            Ok(cloned.into())
        }
    }

    #[implement(IExplorerCommand)]
    struct RootMenuCommand {
        _counter: ObjectCounter,
    }

    impl RootMenuCommand {
        fn new() -> Self {
            Self {
                _counter: ObjectCounter::new(),
            }
        }
    }

    impl IExplorerCommand_Impl for RootMenuCommand_Impl {
        fn GetTitle(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            alloc_co_task_wide(root_title())
        }

        fn GetIcon(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            icon_spec()
        }

        fn GetToolTip(&self, _psiitemarray: Ref<IShellItemArray>) -> Result<PWSTR> {
            Err(Error::from(E_NOTIMPL))
        }

        fn GetCanonicalName(&self) -> Result<GUID> {
            Ok(CLSID_ROOT_MENU)
        }

        fn GetState(&self, psiitemarray: Ref<IShellItemArray>, _foktobeslow: BOOL) -> Result<u32> {
            if has_any_supported_target(&psiitemarray) {
                Ok(ECS_ENABLED.0 as u32)
            } else {
                Ok(ECS_HIDDEN.0 as u32)
            }
        }

        fn Invoke(&self, _psiitemarray: Ref<IShellItemArray>, _pbc: Ref<IBindCtx>) -> Result<()> {
            Err(Error::from(E_NOTIMPL))
        }

        fn GetFlags(&self) -> Result<u32> {
            Ok(ECF_HASSUBCOMMANDS.0 as u32)
        }

        fn EnumSubCommands(&self) -> Result<IEnumExplorerCommand> {
            Ok(SubCommandEnum::new().into())
        }
    }

    #[implement(IClassFactory)]
    struct ClassFactory {
        _counter: ObjectCounter,
    }

    impl ClassFactory {
        fn new() -> Self {
            Self {
                _counter: ObjectCounter::new(),
            }
        }
    }

    impl IClassFactory_Impl for ClassFactory_Impl {
        fn CreateInstance(
            &self,
            punkouter: Ref<IUnknown>,
            riid: *const GUID,
            ppvobject: *mut *mut c_void,
        ) -> Result<()> {
            if ppvobject.is_null() || riid.is_null() {
                return Err(Error::from(E_POINTER));
            }
            unsafe { *ppvobject = std::ptr::null_mut() };
            if punkouter.is_some() {
                return Err(Error::from(CLASS_E_NOAGGREGATION));
            }
            let cmd: IExplorerCommand = RootMenuCommand::new().into();
            unsafe { cmd.query(riid, ppvobject) }.ok()
        }

        fn LockServer(&self, flock: BOOL) -> Result<()> {
            if flock.as_bool() {
                ACTIVE_OBJECTS.fetch_add(1, Ordering::AcqRel);
            } else {
                ACTIVE_OBJECTS.fetch_sub(1, Ordering::AcqRel);
            }
            Ok(())
        }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn DllMain(
        hinst: HINSTANCE,
        reason: u32,
        _reserved: *mut c_void,
    ) -> BOOL {
        if reason == DLL_PROCESS_ATTACH {
            MODULE_HANDLE.store(hinst.0 as usize, Ordering::Release);
        }
        BOOL(1)
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn DllGetClassObject(
        rclsid: *const GUID,
        riid: *const GUID,
        ppv: *mut *mut c_void,
    ) -> HRESULT {
        if ppv.is_null() {
            return E_POINTER;
        }
        unsafe { *ppv = std::ptr::null_mut() };
        if rclsid.is_null() || riid.is_null() {
            return E_INVALIDARG;
        }
        if unsafe { *rclsid } != CLSID_ROOT_MENU {
            return CLASS_E_CLASSNOTAVAILABLE;
        }
        let factory: IClassFactory = ClassFactory::new().into();
        unsafe { factory.query(riid, ppv) }
    }

    #[unsafe(no_mangle)]
    pub extern "system" fn DllCanUnloadNow() -> HRESULT {
        if ACTIVE_OBJECTS.load(Ordering::Acquire) <= 0 {
            S_OK
        } else {
            S_FALSE
        }
    }
}
