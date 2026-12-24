// One requested point only. Never read field values, document contents or the clipboard.
using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Automation;
using System.Diagnostics;
using System.Text;
using System.Web.Script.Serialization;

static class ElementProbe {
    delegate bool Visit(IntPtr hwnd, IntPtr data);
    [StructLayout(LayoutKind.Sequential)] struct Box { public int left, top, right, bottom; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Visit cb, IntPtr data);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Box rect);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out int pid);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr mode);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int attr, out int v, int size);

    static string Clean(string value) {
        return String.IsNullOrEmpty(value) ? "" : value.Substring(0, Math.Min(value.Length,160));
    }
    static AutomationElement Find(IntPtr hwnd, Point p) {
        var current = AutomationElement.FromHandle(hwnd);
        // FromPoint may return the transparent drawing surface. Only trust descendants of the selected window.
        var walk = TreeWalker.RawViewWalker;
        try {
            var hit = AutomationElement.FromPoint(p);
            var parent = hit;
            for (int i=0; parent != null && i<40; i++, parent=walk.GetParent(parent))
                if (Automation.Compare(parent,current)) return hit;
        } catch (ElementNotAvailableException) {}
        int remaining = 1200;
        for (int depth=0; depth<40 && remaining>0; depth++) {
            AutomationElement next = null;
            for (var c=walk.GetFirstChild(current); c!=null && remaining-- > 0; c=walk.GetNextSibling(c)) {
                if (c.Current.BoundingRectangle.Contains(p) && !c.Current.IsOffscreen) { next=c; break; }
            }
            if (next==null) break;
            current=next;
        }
        return current;
    }
    [MTAThread]
    static int Main(string[] args) {
        try {
            SetThreadDpiAwarenessContext(new IntPtr(-4));
            var p = new Point(int.Parse(args[0]),int.Parse(args[1]));
            int owner=int.Parse(args[2]);
            long target=long.Parse(args[3]);
            IntPtr hwnd=IntPtr.Zero;
            int pid=0;
            EnumWindows(delegate(IntPtr h,IntPtr data) {
                Box b; int cloak;
                if ((target!=0 && h.ToInt64()!=target) || !IsWindowVisible(h)
                    || !GetWindowRect(h,out b) || p.X<b.left || p.Y<b.top || p.X>=b.right || p.Y>=b.bottom
                    || (DwmGetWindowAttribute(h,14,out cloak,4)==0 && cloak!=0)) return true;
                GetWindowThreadProcessId(h,out pid);
                if (pid==owner) return true;
                hwnd=h;
                return false;
            },IntPtr.Zero);
            if (hwnd==IntPtr.Zero) return 1;
            var hit=Find(hwnd,p);
            if (hit==null || hit.Current.IsPassword) return 1;
            var item=hit.Current;
            Rect r=item.BoundingRectangle;
            if (r.IsEmpty || !r.Contains(p)) return 1;
            string role=item.ControlType.ProgrammaticName.Replace("ControlType.","");
            if (role=="Window" || role=="Document" || role=="Pane" || role=="Group") return 1;
            var attr=AutomationProperty.LookupById(30101);
            string aria=attr==null ? "" : hit.GetCurrentPropertyValue(attr,true) as string;
            Console.OutputEncoding=new UTF8Encoding(false);
            Console.WriteLine(new JavaScriptSerializer().Serialize(new {
                x=r.X, y=r.Y, width=r.Width, height=r.Height,
                name=Clean(item.Name), role=role, ariaRole=Clean(aria), automationId=Clean(item.AutomationId),
                app=Process.GetProcessById(pid).ProcessName
            }));
            return 0;
        } catch { return 1; }
    }
}
