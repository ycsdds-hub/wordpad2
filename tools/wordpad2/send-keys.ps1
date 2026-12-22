# wordpad2: presses real keys (SendInput) so the Windows Korean IME composes the text. Ported from
# wordpad scripts/send-keys.ps1. Keys go only to the window of -ProcessId: it is checked before each
# key, and nothing is sent while the person at the PC is typing (-IdleSeconds).
# powershell -File tools/wordpad2/send-keys.ps1 -ProcessId <pid> -Window <hwnd> -Keys "HANGUL,G,K,S" [-IdleSeconds 30]
param([int]$ProcessId, [long]$Window, [string]$Keys, [int]$IdleSeconds = 0)
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class K {
  [StructLayout(LayoutKind.Sequential)] public struct KI { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit, Size=40)] public struct IN { [FieldOffset(0)] public uint type; [FieldOffset(8)] public KI ki; }
  [StructLayout(LayoutKind.Sequential)] public struct LI { public uint size; public uint time; }
  [DllImport("user32.dll")] public static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint type);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref LI i);
  public static uint Idle() { var i = new LI(); i.size = 8; GetLastInputInfo(ref i); return ((uint)Environment.TickCount - i.time) / 1000; }
  public static uint Front() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  public static void Key(ushort vk) {
    var a = new IN[2];
    a[0].type = 1; a[0].ki.vk = vk; a[0].ki.scan = (ushort)MapVirtualKey(vk, 0);
    a[1] = a[0]; a[1].ki.flags = 2;
    SendInput(2, a, Marshal.SizeOf(typeof(IN)));
  }
}
"@
$idle = [K]::Idle()
if ($idle -lt $IdleSeconds) { Write-Output "in use: last input $idle s ago"; exit 4 }
[K]::SetForegroundWindow([IntPtr]$Window) | Out-Null
Start-Sleep -Milliseconds 300
$named = @{ HANGUL = 0x15; SPACE = 0x20; BACK = 0x08; TAB = 0x09; ENTER = 0x0D; LEFT = 0x25; RIGHT = 0x27 }
foreach ($k in $Keys.Split(',')) {
  if ([K]::Front() -ne $ProcessId) { Write-Output "another window is in front, stopped before $k"; exit 3 }
  $vk = if ($named.ContainsKey($k)) { $named[$k] } else { [int][char]$k }
  [K]::Key([uint16]$vk)
  Start-Sleep -Milliseconds 80
}
Write-Output 'sent'
