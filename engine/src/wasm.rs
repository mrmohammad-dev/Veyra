//! Single-threaded WASM bridge. The caller fills our initialized input slice
//! before invoking run. The output remains valid until the next call.
use std::cell::RefCell;

thread_local! {
    static DATA: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[no_mangle]
pub extern "C" fn prepare(size: usize) -> *mut u8 {
    if size > 16 * 1024 * 1024 {
        return std::ptr::null_mut();
    }
    DATA.with(|cell| {
        let mut data = cell.borrow_mut();
        data.resize(size, 0);
        data.as_mut_ptr()
    })
}

#[no_mangle]
pub extern "C" fn run() -> usize {
    DATA.with(|cell| {
        let mut data = cell.borrow_mut();
        let mut output = Vec::new();
        if super::search(&data[..], &mut output).is_err() {
            return 0;
        }
        *data = output;
        data.len()
    })
}

#[no_mangle]
pub extern "C" fn output() -> *const u8 {
    DATA.with(|cell| cell.borrow().as_ptr())
}
