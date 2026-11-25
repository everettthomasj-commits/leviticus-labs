// Reads a window's taskbar identity (AppUserModelID) and stamps one onto a shortcut, so the pinned
// shortcut and the Chrome app window share one taskbar button. Loaded by make-shortcut.ps1 via Add-Type.
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class Aumid {
  [StructLayout(LayoutKind.Sequential, Pack = 4)]
  public struct PropertyKey { public Guid fmtid; public uint pid; }
  [StructLayout(LayoutKind.Explicit)]
  public struct PropVariant {
    [FieldOffset(0)] public ushort vt;
    [FieldOffset(8)] public IntPtr p;
    [FieldOffset(16)] public IntPtr pad; // PROPVARIANT is 24 bytes on 64-bit
  }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    void GetCount(out uint c);
    void GetAt(uint i, out PropertyKey k);
    void GetValue(ref PropertyKey k, out PropVariant v);
    void SetValue(ref PropertyKey k, ref PropVariant v);
    void Commit();
  }
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ps);
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHGetPropertyStoreFromParsingName(string path, IntPtr bc, int flags, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore ps);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);

  static PropertyKey Key = new PropertyKey { fmtid = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"), pid = 5 };
  static Guid IID = typeof(IPropertyStore).GUID;

  /// The AppUserModelID of the first visible window whose title contains `title`, or null.
  public static string ForWindowTitled(string title) {
    string found = null;
    EnumWindows((h, l) => {
      var sb = new StringBuilder(512);
      GetWindowText(h, sb, sb.Capacity);
      if (!IsWindowVisible(h) || !sb.ToString().Contains(title)) return true;
      IPropertyStore ps;
      if (SHGetPropertyStoreForWindow(h, ref IID, out ps) != 0) return true;
      PropVariant v; ps.GetValue(ref Key, out v);
      if (v.vt == 31 && v.p != IntPtr.Zero) { found = Marshal.PtrToStringUni(v.p); return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }

  /// Writes `id` as the shortcut's AppUserModelID.
  public static void SetOnShortcut(string lnk, string id) {
    IPropertyStore ps;
    Marshal.ThrowExceptionForHR(SHGetPropertyStoreFromParsingName(lnk, IntPtr.Zero, 2 /* GPS_READWRITE */, ref IID, out ps));
    var v = new PropVariant { vt = 31, p = Marshal.StringToCoTaskMemUni(id) };
    ps.SetValue(ref Key, ref v);
    ps.Commit();
    Marshal.FreeCoTaskMem(v.p);
  }
}
