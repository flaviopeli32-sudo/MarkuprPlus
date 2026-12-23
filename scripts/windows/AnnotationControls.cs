// Windows recording controls. Emit only changes to the drawing, zoom and mouse-button states.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

static class AnnotationControls {
    [StructLayout(LayoutKind.Sequential)] struct Point { public int X, Y; }
    [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
    [DllImport("user32.dll")] static extern bool GetCursorPos(out Point point);
    static bool Down(int key) { return GetAsyncKeyState(key) < 0; }
    static bool zoom;
    static bool Drawing(bool ctrl, bool space) {
        zoom = ctrl && (zoom || space);
        return ctrl && !zoom;
    }
    static int Main(string[] args) {
        if (args.Length != 1) return 1;
        bool test = args[0] == "--check";
        if (test && (!Drawing(true, false) || Drawing(true, true) || Drawing(true, false)
            || !zoom || Drawing(false, false) || zoom)) return 2;
        using (var owner = test ? null : Process.GetProcessById(int.Parse(args[0]))) {
            int seq = 0;
            bool oldDraw = false, oldMouse = false, oldZoom = false;
            while (test || !owner.HasExited) {
                bool ctrl = Down(0x11);
                bool draw = Drawing(ctrl, ctrl && Down(0x20));
                bool mouse = Down(0x01);
                if (seq == 0 || draw != oldDraw || mouse != oldMouse || zoom != oldZoom) {
                    Point p;
                    GetCursorPos(out p);
                    Console.WriteLine("{{\"sequence\":{0},\"modifierDown\":{1},\"primaryDown\":{2},\"zooming\":{3},\"cursor\":{{\"x\":{4},\"y\":{5}}},\"capturedAt\":{6}}}",
                        ++seq, draw ? "true" : "false", mouse ? "true" : "false", zoom ? "true" : "false",
                        p.X, p.Y, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
                    Console.Out.Flush();
                    oldDraw = draw; oldMouse = mouse; oldZoom = zoom;
                }
                if (test) return 0;
                Thread.Sleep(8);
            }
        }
        return 0;
    }
}
