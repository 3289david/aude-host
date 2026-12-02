// Aude Link (Windows 앱)
// 내 PC 의 서버 · 프로그램을 Aude 중계 서버로 이어 주소 하나로 연다. 공유기 설정 필요 없음.
// Windows 에 기본으로 들어 있는 .NET Framework 4.x 로 만들어져 따로 설치할 것이 없다.
// 빌드: node apps/tunnel/agent-win/build.mjs
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Timer = System.Threading.Timer;

[assembly: System.Reflection.AssemblyTitle("Aude Link")]
[assembly: System.Reflection.AssemblyProduct("Aude Link")]
[assembly: System.Reflection.AssemblyCompany("Aude Host")]
[assembly: System.Reflection.AssemblyVersion("1.1.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.1.0.0")]

namespace AudeLink
{
    static class Program
    {
        public const string Version = "1.1.0";

        public static void LogError(Exception e)
        {
            try { File.AppendAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "aude-link-error.log"), DateTime.Now + " " + e + Environment.NewLine); } catch { }
        }

        [STAThread]
        static int Main(string[] args)
        {
            var opt = Args.Parse(args);
            bool created;
            using (var mutex = new Mutex(true, "AudeLink.SingleInstance", out created))
            {
                if (!created && !opt.NoUi && opt.Snapshot == null)
                {
                    try { EventWaitHandle.OpenExisting("AudeLink.Show").Set(); } catch { }
                    return 0;
                }
                var link = new Link(opt);
                if (opt.NoUi)
                {
                    // 테스트용: 창 없이 연결만
                    link.Start(opt.Key ?? link.Config.Get("token"));
                    Thread.Sleep(opt.Seconds > 0 ? opt.Seconds * 1000 : Timeout.Infinite);
                    return 0;
                }
                // 문제가 생기면 프로그램 옆 aude-link-error.log 에 남긴다
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += (s, e) => LogError(e.Exception);
                AppDomain.CurrentDomain.UnhandledException += (s, e) => LogError(e.ExceptionObject as Exception);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var form = new MainForm(link, opt);
                Application.Run(form);
                return 0;
            }
        }
    }

    static class Err { }
    class Args
    {
        public string Key, Relay, Snapshot, ServerDir;
        public bool NoUi, Background;
        public int Seconds;
        public static Args Parse(string[] a)
        {
            var o = new Args();
            for (int i = 0; i < a.Length; i++)
            {
                string v = i + 1 < a.Length ? a[i + 1] : null;
                if (a[i] == "--key") { o.Key = v; i++; }
                else if (a[i] == "--relay") { o.Relay = v; i++; }
                else if (a[i] == "--snapshot") { o.Snapshot = v; i++; }
                else if (a[i] == "--server-dir") { o.ServerDir = v; i++; }
                else if (a[i] == "--seconds") { int.TryParse(v, out o.Seconds); i++; }
                else if (a[i] == "--no-ui") o.NoUi = true;
                else if (a[i] == "--background") o.Background = true;
                else if (a[i].StartsWith("audt_")) o.Key = a[i];
            }
            return o;
        }
    }

    /// 설정 파일 (프로그램 옆 aude-link.json)
    class Config
    {
        readonly string file;
        Dictionary<string, object> d = new Dictionary<string, object>();
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
        public Config()
        {
            file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "aude-link.json");
            try { if (File.Exists(file)) d = Json.Deserialize<Dictionary<string, object>>(File.ReadAllText(file)) ?? d; } catch { }
        }
        public string Get(string k) { object v; return d.TryGetValue(k, out v) && v != null ? v.ToString() : null; }
        public void Set(string k, string v) { if (v == null) d.Remove(k); else d[k] = v; try { File.WriteAllText(file, Json.Serialize(d)); } catch { } }
    }

    /// 연결 엔진: 중계 서버와 이어 두고, 친구가 들어오면 내 서버로 넘긴다
    class Link
    {
        public readonly Config Config = new Config();
        readonly string relayHost; readonly int relayPort;
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

        // 화면에 보여 줄 상태 (lock(this))
        public string Phase = "need-key"; // need-key · connecting · online · offline · error
        public string Error, Address, Name, Plan;
        public int LocalPort; public bool Udp;
        public bool? ServerUp; public List<string> Players; public bool Rcon;
        public readonly string ServerDir;
        public readonly List<string> Events = new List<string>();

        string token; TcpClient ctl; Stream ctlStream; readonly object writeLock = new object();
        int generation; long localDownAt;

        public Link(Args opt)
        {
            string relay = opt.Relay ?? Environment.GetEnvironmentVariable("AUDE_TUNNEL_RELAY") ?? Config.Get("relay") ?? "tunnel.aude.kr:7700";
            int i = relay.LastIndexOf(':');
            relayHost = relay.Substring(0, i); relayPort = int.Parse(relay.Substring(i + 1));
            ServerDir = FindServerDir(opt.ServerDir);
        }

        public void Event(string text)
        {
            lock (this) { Events.Add(DateTime.Now.ToString("HH:mm") + " · " + text); if (Events.Count > 30) Events.RemoveAt(0); }
        }

        public void Start(string key)
        {
            if (string.IsNullOrEmpty(key)) { lock (this) Phase = "need-key"; return; }
            Config.Set("token", key);
            int gen = Interlocked.Increment(ref generation);
            CloseCtl();
            token = key;
            lock (this) { Phase = "connecting"; Error = null; Address = null; }
            var t = new Thread(() => Run(gen)) { IsBackground = true };
            t.Start();
        }

        /// 앱에서 "내 PC 의 어느 포트로 보낼지" 바꾼다. 바로 적용하고 서버에도 저장
        public void SetLocalPort(int port)
        {
            lock (this) { LocalPort = port; ServerUp = null; }
            Send(M("t", "setport", "port", port));
            ThreadPool.QueueUserWorkItem(_ => Status());
        }

        /// 이 PC 에서 포트를 열고 기다리는 프로그램들 (Cloudflare Tunnel 처럼 골라서 열 수 있게)
        public static List<Tuple<string, int>> Listening(bool udp)
        {
            var list = new List<Tuple<string, int>>();
            try
            {
                var psi = new System.Diagnostics.ProcessStartInfo("netstat", udp ? "-ano -p UDP" : "-ano -p TCP") { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true };
                string text;
                using (var pr = System.Diagnostics.Process.Start(psi)) { text = pr.StandardOutput.ReadToEnd(); pr.WaitForExit(3000); }
                var skip = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "System", "svchost", "lsass", "wininit", "services", "spoolsv", "Idle", "AudeLink", "msedge", "chrome", "OneDrive", "Teams", "Spotify", "Discord", "steam", "steamwebhelper", "jhi_service", "mDNSResponder", "WmiPrvSE", "SearchHost" };
                var seen = new HashSet<int>();
                foreach (var raw in text.Split('\n'))
                {
                    var c = Regex.Split(raw.Trim(), @"\s+");
                    if (c.Length < 4 || c[0] != (udp ? "UDP" : "TCP")) continue;
                    if (!udp && (c.Length < 5 || c[3] != "LISTENING")) continue;
                    int colon = c[1].LastIndexOf(':'); int port; int pid;
                    if (colon < 0 || !int.TryParse(c[1].Substring(colon + 1), out port) || !int.TryParse(c[c.Length - 1], out pid)) continue;
                    if (port >= 49152 || port < 80 && port != 25 || seen.Contains(port)) continue;
                    string name;
                    try { name = System.Diagnostics.Process.GetProcessById(pid).ProcessName; } catch { continue; }
                    if (skip.Contains(name)) continue;
                    seen.Add(port);
                    list.Add(Tuple.Create(name, port));
                }
            }
            catch { }
            return list.OrderBy(x => x.Item2).ToList();
        }

        void CloseCtl() { try { if (ctl != null) ctl.Close(); } catch { } ctl = null; }

        void Send(Dictionary<string, object> m)
        {
            byte[] b = Encoding.UTF8.GetBytes(Json.Serialize(m) + "\n");
            lock (writeLock) { try { if (ctlStream != null) ctlStream.Write(b, 0, b.Length); } catch { } }
        }
        static Dictionary<string, object> M(params object[] kv)
        {
            var d = new Dictionary<string, object>();
            for (int i = 0; i + 1 < kv.Length; i += 2) d[(string)kv[i]] = kv[i + 1];
            return d;
        }

        void Run(int gen)
        {
            int attempt = 0;
            while (gen == generation)
            {
                bool fatal = false, wasOnline = false;
                try
                {
                    var c = new TcpClient(); c.NoDelay = true;
                    c.Connect(relayHost, relayPort);
                    ctl = c; ctlStream = c.GetStream();
                    Send(M("t", "hello", "token", token, "v", Program.Version, "app", "windows"));
                    var reader = new StreamReader(ctlStream, new UTF8Encoding(false));
                    var pinger = new Timer(_ => Send(M("t", "ping")), null, 20000, 20000);
                    Timer statusT = null, logT = null;
                    try
                    {
                        string line;
                        while (gen == generation && (line = reader.ReadLine()) != null)
                        {
                            Dictionary<string, object> m;
                            try { m = Json.Deserialize<Dictionary<string, object>>(line); } catch { continue; }
                            string t = S(m, "t");
                            if (t == "ok")
                            {
                                attempt = 0; wasOnline = true;
                                lock (this)
                                {
                                    Phase = "online"; Error = null;
                                    Address = S(m, "address"); Name = S(m, "name"); Plan = S(m, "plan");
                                    LocalPort = Convert.ToInt32(m["localPort"]); Udp = m.ContainsKey("udp") && (bool)m["udp"];
                                }
                                Event("연결됐어요.");
                                statusT = new Timer(_ => Status(), null, 0, 10000);
                                if (ServerDir != null) logT = new Timer(_ => Logs(), null, 1000, 1000);
                            }
                            else if (t == "err")
                            {
                                fatal = true;
                                string msg = S(m, "msg");
                                lock (this) { Error = msg; Phase = "error"; Address = null; }
                                if (msg != null && msg.Contains("키가 맞지")) { Config.Set("token", null); lock (this) Phase = "need-key"; }
                            }
                            else if (t == "warn") Event(S(m, "msg"));
                            else if (t == "port" && m.ContainsKey("ok") && (bool)m["ok"]) Event("보낼 곳을 바꿨어요.");
                            else if (t == "open")
                            {
                                string id = S(m, "id"); bool udp = m.ContainsKey("udp") && (bool)m["udp"];
                                ThreadPool.QueueUserWorkItem(_ => { if (udp) OpenUdp(id); else OpenTcp(id); });
                            }
                            else if (t == "cmd")
                            {
                                string id = S(m, "id"), cmd = S(m, "command");
                                ThreadPool.QueueUserWorkItem(_ => RunCommand(id, cmd));
                            }
                        }
                    }
                    finally
                    {
                        pinger.Dispose(); if (statusT != null) statusT.Dispose(); if (logT != null) logT.Dispose();
                        CloseCtl();
                    }
                }
                catch { }
                if (gen != generation || fatal) return;
                int wait = Math.Min(30, 1 << Math.Min(attempt, 5)); attempt++;
                lock (this) Phase = "offline";
                Event(wasOnline ? "연결이 끊겼어요. 다시 연결할게요." : "중계 서버에 연결하지 못했어요. 다시 시도할게요.");
                for (int i = 0; i < wait * 10 && gen == generation; i++) Thread.Sleep(100);
            }
        }

        static string S(Dictionary<string, object> m, string k) { object v; return m.TryGetValue(k, out v) && v != null ? v.ToString() : null; }

        TcpClient DataConn(string id)
        {
            var c = new TcpClient(); c.NoDelay = true;
            c.Connect(relayHost, relayPort);
            byte[] b = Encoding.UTF8.GetBytes(Json.Serialize(M("t", "data", "token", token, "id", id)) + "\n");
            c.GetStream().Write(b, 0, b.Length);
            return c;
        }

        void LocalDown()
        {
            long now = Environment.TickCount;
            if (now - localDownAt < 30000 && localDownAt != 0) return;
            localDownAt = now;
            Event("누가 들어오려 했는데 내 서버가 꺼져 있어요.");
        }

        void OpenTcp(string id)
        {
            TcpClient local = null, data = null;
            try
            {
                local = new TcpClient(); local.NoDelay = true;
                try { local.Connect(IPAddress.Loopback, LocalPort); } catch { LocalDown(); local.Close(); return; }
                data = DataConn(id);
                var a = local; var b = data;
                Action close = () => { try { a.Close(); } catch { } try { b.Close(); } catch { } };
                Task.Run(() => { try { a.GetStream().CopyTo(b.GetStream()); } catch { } close(); });
                Task.Run(() => { try { b.GetStream().CopyTo(a.GetStream()); } catch { } close(); });
            }
            catch { if (local != null) local.Close(); if (data != null) data.Close(); }
        }

        void OpenUdp(string id)
        {
            UdpClient u = null; TcpClient data = null;
            try
            {
                u = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0));
                data = DataConn(id);
                var s = data.GetStream(); var uu = u; var dd = data;
                var target = new IPEndPoint(IPAddress.Loopback, LocalPort);
                long last = Environment.TickCount;
                Action close = () => { try { uu.Close(); } catch { } try { dd.Close(); } catch { } };
                // 중계 → 내 서버: [길이 2바이트][데이터]
                Task.Run(() =>
                {
                    try
                    {
                        var hdr = new byte[2];
                        while (true)
                        {
                            if (!ReadFull(s, hdr, 2)) break;
                            int n = (hdr[0] << 8) | hdr[1];
                            var buf = new byte[n];
                            if (!ReadFull(s, buf, n)) break;
                            uu.Send(buf, n, target); last = Environment.TickCount;
                        }
                    }
                    catch { }
                    close();
                });
                // 내 서버 → 중계
                Task.Run(() =>
                {
                    try
                    {
                        while (true)
                        {
                            IPEndPoint from = null;
                            var b = uu.Receive(ref from);
                            var f = new byte[b.Length + 2]; f[0] = (byte)(b.Length >> 8); f[1] = (byte)b.Length; Buffer.BlockCopy(b, 0, f, 2, b.Length);
                            lock (s) s.Write(f, 0, f.Length);
                            last = Environment.TickCount;
                        }
                    }
                    catch { }
                    close();
                });
                // 60초 동안 아무것도 없으면 닫는다
                Task.Run(() => { while (Environment.TickCount - last < 60000) Thread.Sleep(5000); close(); });
            }
            catch { if (u != null) u.Close(); if (data != null) data.Close(); }
        }

        static bool ReadFull(Stream s, byte[] b, int n)
        {
            int got = 0;
            while (got < n) { int r = s.Read(b, got, n - got); if (r <= 0) return false; got += r; }
            return true;
        }

        // ── 웹 관리창: 서버 폴더의 로그 · RCON 명령어 · 접속자
        static string FindServerDir(string given)
        {
            var list = new List<string>();
            if (given != null) list.Add(given);
            list.Add(Environment.CurrentDirectory);
            list.Add(AppDomain.CurrentDomain.BaseDirectory);
            foreach (var d in list) if (d != null && File.Exists(Path.Combine(d, "server.properties"))) return d;
            return null;
        }

        Dictionary<string, string> Props()
        {
            var o = new Dictionary<string, string>();
            if (ServerDir == null) return o;
            try
            {
                foreach (var l in File.ReadAllLines(Path.Combine(ServerDir, "server.properties")))
                {
                    int i = l.IndexOf('=');
                    if (i > 0 && !l.StartsWith("#")) o[l.Substring(0, i).Trim()] = l.Substring(i + 1).Trim();
                }
            }
            catch { }
            return o;
        }

        bool RconInfo(out int port, out string password)
        {
            var p = Props(); port = 25575; password = null;
            string v;
            if (!p.TryGetValue("enable-rcon", out v) || v != "true") return false;
            if (!p.TryGetValue("rcon.password", out password) || string.IsNullOrEmpty(password)) return false;
            if (p.TryGetValue("rcon.port", out v)) int.TryParse(v, out port);
            return true;
        }

        /// 사용자가 [켜기] 를 눌렀을 때만 server.properties 의 RCON 을 켠다
        public string EnableRcon()
        {
            if (ServerDir == null) return "서버 폴더에서 실행해 주세요.";
            try
            {
                string f = Path.Combine(ServerDir, "server.properties");
                string txt = File.ReadAllText(f);
                string pw = Guid.NewGuid().ToString("N").Substring(0, 24);
                Func<string, string, string> set = (k, v) =>
                {
                    var re = new Regex("^" + Regex.Escape(k) + "=.*$", RegexOptions.Multiline);
                    return re.IsMatch(txt) ? re.Replace(txt, k + "=" + v) : txt.TrimEnd() + Environment.NewLine + k + "=" + v + Environment.NewLine;
                };
                txt = set("enable-rcon", "true");
                if (!Regex.IsMatch(txt, @"^rcon\.port=\d+", RegexOptions.Multiline)) txt = set("rcon.port", "25575");
                if (!Regex.IsMatch(txt, @"^rcon\.password=.+$", RegexOptions.Multiline)) txt = set("rcon.password", pw);
                File.WriteAllText(f, txt);
                Event("명령어 쓰기를 켰어요. 서버를 한 번 다시 켜 주세요.");
                return null;
            }
            catch (Exception e) { return e.Message; }
        }

        static string RconRun(int port, string password, string command)
        {
            using (var c = new TcpClient())
            {
                c.ReceiveTimeout = 4000; c.SendTimeout = 4000;
                try { c.Connect(IPAddress.Loopback, port); } catch { throw new Exception("서버에 명령을 보낼 수 없어요. 서버가 켜져 있는지 확인해 주세요."); }
                var s = c.GetStream();
                Action<int, int, string> send = (id, type, body) =>
                {
                    var b = Encoding.UTF8.GetBytes(body);
                    var p = new byte[14 + b.Length];
                    BitConverter.GetBytes(10 + b.Length).CopyTo(p, 0); BitConverter.GetBytes(id).CopyTo(p, 4); BitConverter.GetBytes(type).CopyTo(p, 8);
                    b.CopyTo(p, 12); s.Write(p, 0, p.Length);
                };
                Func<Tuple<int, string>> recv = () =>
                {
                    var h = new byte[4]; if (!ReadFull(s, h, 4)) throw new Exception("RCON 응답이 없어요.");
                    int len = BitConverter.ToInt32(h, 0);
                    var b = new byte[len]; if (!ReadFull(s, b, len)) throw new Exception("RCON 응답이 없어요.");
                    return Tuple.Create(BitConverter.ToInt32(b, 0), Encoding.UTF8.GetString(b, 8, Math.Max(0, len - 10)));
                };
                send(1, 3, password);
                var auth = recv();
                if (auth.Item1 == -1) throw new Exception("RCON 비밀번호가 맞지 않아요.");
                send(2, 2, command);
                var sb = new StringBuilder();
                try { c.ReceiveTimeout = 400; while (true) { var r = recv(); if (r.Item1 == 2) sb.Append(r.Item2); } } catch { }
                return sb.ToString();
            }
        }

        void RunCommand(string id, string command)
        {
            int port; string pw;
            if (!RconInfo(out port, out pw))
            {
                Send(M("t", "cmdres", "id", id, "error", ServerDir != null ? "명령어 쓰기가 꺼져 있어요. Aude Link 창에서 [켜기] 를 눌러 주세요." : "Aude Link 를 서버 폴더에서 실행해야 명령어를 쓸 수 있어요."));
                return;
            }
            try { Send(M("t", "cmdres", "id", id, "out", RconRun(port, pw, command ?? ""))); }
            catch (Exception e) { Send(M("t", "cmdres", "id", id, "error", e.Message)); }
        }

        void Status()
        {
            try
            {
                bool up = true;
                if (!Udp)
                {
                    using (var c = new TcpClient())
                    {
                        var ar = c.BeginConnect(IPAddress.Loopback, LocalPort, null, null);
                        up = ar.AsyncWaitHandle.WaitOne(1500) && c.Connected;
                    }
                }
                List<string> players = null;
                int port; string pw;
                bool rcon = RconInfo(out port, out pw);
                if (rcon && up)
                {
                    try
                    {
                        var o = RconRun(port, pw, "list");
                        int i = o.IndexOf(':');
                        players = i >= 0 ? o.Substring(i + 1).Split(',').Select(x => x.Trim()).Where(x => x.Length > 0).ToList() : new List<string>();
                    }
                    catch { }
                }
                lock (this) { ServerUp = up; Players = players; Rcon = rcon; }
                Send(M("t", "status", "server", up, "players", players, "log", ServerDir != null, "rcon", rcon));
            }
            catch { }
        }

        long logPos = -1;
        void Logs()
        {
            try
            {
                string f = Path.Combine(ServerDir, "logs", "latest.log");
                if (!File.Exists(f)) return;
                using (var fs = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    long size = fs.Length;
                    if (logPos < 0 || size < logPos) logPos = Math.Max(0, size - 16 * 1024);
                    if (size == logPos) return;
                    int len = (int)Math.Min(size - logPos, 256 * 1024);
                    var b = new byte[len]; fs.Seek(logPos, SeekOrigin.Begin);
                    int n = fs.Read(b, 0, len);
                    int cut = Array.LastIndexOf(b, (byte)'\n', n - 1);
                    if (cut < 0) return;
                    logPos += cut + 1;
                    var lines = Encoding.UTF8.GetString(b, 0, cut).Split('\n').Select(x => x.TrimEnd('\r')).Where(x => x.Length > 0).ToList();
                    if (lines.Count > 300) lines = lines.Skip(lines.Count - 300).ToList();
                    if (lines.Count > 0) Send(M("t", "log", "lines", lines));
                }
            }
            catch { }
        }
    }

    // ── 화면
    class Theme
    {
        public static readonly Color Bg = Color.FromArgb(7, 8, 12), Card = Color.FromArgb(14, 16, 24), Line = Color.FromArgb(35, 37, 58),
            Text = Color.FromArgb(244, 244, 248), Muted = Color.FromArgb(139, 143, 168), Accent = Color.FromArgb(139, 92, 246),
            Ok = Color.FromArgb(110, 231, 160), Warn = Color.FromArgb(251, 191, 36), Bad = Color.FromArgb(248, 113, 113);
        public static Font F(float size, bool bold = false) { return new Font("Malgun Gothic", size, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Point); }
        public static GraphicsPath Round(Rectangle r, int rad)
        {
            var p = new GraphicsPath(); int d = rad * 2;
            p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure();
            return p;
        }
    }

    /// 둥근 카드
    class CardPanel : Panel
    {
        public CardPanel() { DoubleBuffered = true; BackColor = Theme.Bg; Padding = new Padding(18); }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var r = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var p = Theme.Round(r, 16)) using (var b = new SolidBrush(Theme.Card)) using (var pen = new Pen(Theme.Line)) { e.Graphics.FillPath(b, p); e.Graphics.DrawPath(pen, p); }
        }
    }

    /// 둥근 버튼
    class PillButton : Button
    {
        public Color Fill = Color.White, Fore = Color.FromArgb(5, 6, 10);
        public PillButton() { FlatStyle = FlatStyle.Flat; FlatAppearance.BorderSize = 0; Cursor = Cursors.Hand; Font = Theme.F(11, true); Height = 46; SetStyle(ControlStyles.SupportsTransparentBackColor, true); BackColor = Color.Transparent; }
        protected override void OnPaint(PaintEventArgs e)
        {
            var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.Clear(Parent != null ? (Parent is CardPanel ? Theme.Card : Parent.BackColor) : Theme.Bg);
            var r = new Rectangle(0, 0, Width - 1, Height - 1);
            using (var p = Theme.Round(r, Height / 2 - 1)) using (var b = new SolidBrush(Enabled ? Fill : Color.FromArgb(60, 62, 80))) g.FillPath(b, p);
            TextRenderer.DrawText(g, Text, Font, r, Fore, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }

    class Dot : Control
    {
        public Color Fill = Theme.Ok;
        public Dot() { Size = new Size(12, 12); DoubleBuffered = true; }
        protected override void OnPaint(PaintEventArgs e) { e.Graphics.SmoothingMode = SmoothingMode.AntiAlias; e.Graphics.Clear(Parent is CardPanel ? Theme.Card : Theme.Bg); using (var b = new SolidBrush(Fill)) e.Graphics.FillEllipse(b, 0, 0, Width - 1, Height - 1); }
    }

    class MainForm : Form
    {
        readonly Link link; readonly Args opt;
        readonly Panel keyView = new Panel(), mainView = new Panel(), pickView = new Panel();
        readonly Label targetV = new Label(), targetKind = new Label(), pickErr = new Label();
        readonly ListBox pickList = new ListBox();
        readonly TextBox pickPort = new TextBox();
        bool picking;
        readonly TextBox keyBox = new TextBox();
        readonly Label keyErr = new Label(), status = new Label(), address = new Label(), serverV = new Label(), playersV = new Label(), planV = new Label();
        readonly Dot statusDot = new Dot(), serverDot = new Dot();
        readonly PillButton copyBtn = new PillButton(), rconBtn = new PillButton();
        readonly CardPanel rconCard = new CardPanel();
        readonly LinkLabel change = new LinkLabel();
        readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer();
        bool editingKey;

        public MainForm(Link link, Args opt)
        {
            this.link = link; this.opt = opt;
            Text = "Aude Link"; BackColor = Theme.Bg; ForeColor = Theme.Text; Font = Theme.F(10);
            ClientSize = new Size(420, 560); FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            // 맨 위
            var logo = new PictureBox { Size = new Size(30, 30), Location = new Point(24, 22), SizeMode = PictureBoxSizeMode.Zoom };
            try { logo.Image = Icon.ExtractAssociatedIcon(Application.ExecutablePath).ToBitmap(); } catch { }
            var title = new Label { Text = "Aude Link", Font = Theme.F(14, true), AutoSize = true, Location = new Point(60, 24), ForeColor = Theme.Text };
            Controls.Add(logo); Controls.Add(title);

            BuildKeyView(); BuildMainView(); BuildPickView();

            change.Text = "키 바꾸기"; change.LinkColor = Theme.Muted; change.ActiveLinkColor = Theme.Text; change.Font = Theme.F(9); change.AutoSize = true; change.Location = new Point(330, 30);
            change.LinkClicked += (s, e) => ShowKey(null);
            Controls.Add(change);
            SetupTray();

            tick.Interval = 500; tick.Tick += (s, e) => Render(); tick.Start();
            // Windows 시작 시 자동 실행 (끄지 않았다면 늘 등록해 둔다)
            if (opt.Snapshot == null && link.Config.Get("autostart") != "off") AutoStart(true);
            // 키가 있으면 바로 연결. 백그라운드로 시작했고 키가 있으면 창은 안 띄운다
            string key0 = opt.Key ?? Environment.GetEnvironmentVariable("AUDE_TUNNEL_TOKEN") ?? link.Config.Get("token");
            hidden = opt.Background && !string.IsNullOrEmpty(key0);
            if (!string.IsNullOrEmpty(key0)) link.Start(key0);
            Shown += (s, e) =>
            {
                if (string.IsNullOrEmpty(key0)) ShowKey(null);
                if (opt.Snapshot != null)
                {
                    var t = new System.Windows.Forms.Timer { Interval = Math.Max(1, opt.Seconds) * 1000 };
                    if (Environment.GetEnvironmentVariable("AUDE_SNAP_PICK") == "1") { var pk = new System.Windows.Forms.Timer { Interval = 1500 }; pk.Tick += (x, y) => { pk.Stop(); ShowPick(); }; pk.Start(); }
                    t.Tick += (a, b) => { t.Stop(); Render(); Snap(opt.Snapshot); Quit(); };
                    t.Start();
                }
            };
        }

        NotifyIcon tray; bool quitting, hidden;
        // 백그라운드로 시작하면 창을 만들기만 하고 보여 주지 않는다
        protected override void SetVisibleCore(bool value)
        {
            if (hidden) { value = false; if (!IsHandleCreated) CreateHandle(); }
            base.SetVisibleCore(value);
        }

        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        static bool AutoStartOn()
        {
            try { using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(RunKey)) return k != null && k.GetValue("AudeLink") != null; } catch { return false; }
        }
        void AutoStart(bool on)
        {
            try
            {
                using (var k = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(RunKey, true))
                {
                    if (k == null) return;
                    if (on) k.SetValue("AudeLink", "\"" + Application.ExecutablePath + "\" --background");
                    else k.DeleteValue("AudeLink", false);
                }
                link.Config.Set("autostart", on ? "on" : "off");
            }
            catch { }
        }
        void SetupTray()
        {
            tray = new NotifyIcon { Icon = Icon, Text = "Aude Link", Visible = true };
            var menu = new ContextMenuStrip();
            menu.Items.Add("열기", null, (s, e) => ShowWindow());
            menu.Items.Add("주소 복사", null, (s, e) => { string a; lock (link) a = link.Address; if (!string.IsNullOrEmpty(a)) try { Clipboard.SetText(a); } catch { } });
            menu.Items.Add(new ToolStripSeparator());
            var auto = new ToolStripMenuItem("Windows 시작 시 실행") { Checked = AutoStartOn(), CheckOnClick = true };
            auto.CheckedChanged += (s, e) => AutoStart(auto.Checked);
            menu.Items.Add(auto);
            menu.Items.Add("끝내기", null, (s, e) => Quit());
            tray.ContextMenuStrip = menu;
            tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowWindow(); };
            // 두 번째로 실행하면 이 창을 띄운다
            var signal = new EventWaitHandle(false, EventResetMode.AutoReset, "AudeLink.Show");
            var t = new Thread(() => { while (true) { signal.WaitOne(); try { BeginInvoke((Action)ShowWindow); } catch { } } }) { IsBackground = true };
            t.Start();
        }
        void ShowWindow() { hidden = false; Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); }
        void Quit() { quitting = true; if (tray != null) tray.Visible = false; Application.Exit(); }
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // 닫아도 계속 연결해 둔다 (시계 옆 아이콘에서 다시 열기 · 끝내기)
            if (!quitting && e.CloseReason != CloseReason.WindowsShutDown && e.CloseReason != CloseReason.TaskManagerClosing && e.CloseReason != CloseReason.ApplicationExitCall) { e.Cancel = true; Hide(); return; }
            if (tray != null) tray.Visible = false;
            base.OnFormClosing(e);
        }

        [System.Runtime.InteropServices.DllImport("dwmapi.dll")]
        static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // 제목 표시줄도 어둡게 (Windows 10 1809+ / 11)
            try { int on = 1; if (DwmSetWindowAttribute(Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref on, 4); } catch { }
        }

        void Snap(string file)
        {
            using (var bmp = new Bitmap(Width, Height)) { DrawToBitmap(bmp, new Rectangle(0, 0, Width, Height)); bmp.Save(file, System.Drawing.Imaging.ImageFormat.Png); }
        }

        Label L(string text, float size, bool bold, Color color, int x, int y, Control parent)
        {
            var l = new Label { Text = text, Font = Theme.F(size, bold), ForeColor = color, AutoSize = true, Location = new Point(x, y), BackColor = Color.Transparent };
            parent.Controls.Add(l); return l;
        }

        void BuildKeyView()
        {
            keyView.SetBounds(0, 70, 420, 520); keyView.BackColor = Theme.Bg;
            var card = new CardPanel(); card.SetBounds(24, 10, 372, 250); keyView.Controls.Add(card);
            L("키를 넣어 주세요", 14, true, Theme.Text, 18, 18, card);
            L("대시보드 › Link 에서 복사해요", 9.5f, false, Theme.Muted, 20, 52, card);
            keyBox.SetBounds(20, 88, 332, 30); keyBox.Font = new Font("Consolas", 12); keyBox.BackColor = Color.FromArgb(11, 13, 20); keyBox.ForeColor = Theme.Text; keyBox.BorderStyle = BorderStyle.FixedSingle;
            keyBox.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; Connect(); } };
            card.Controls.Add(keyBox);
            keyErr.SetBounds(20, 126, 332, 22); keyErr.ForeColor = Theme.Bad; keyErr.Font = Theme.F(9); keyErr.BackColor = Color.Transparent; card.Controls.Add(keyErr);
            var go = new PillButton { Text = "연결" }; go.SetBounds(20, 182, 332, 46); go.Click += (s, e) => Connect(); card.Controls.Add(go);
            Controls.Add(keyView);
        }

        void Connect()
        {
            string k = keyBox.Text.Trim();
            if (!k.StartsWith("audt_")) { keyErr.Text = "키는 audt_ 로 시작해요."; return; }
            keyErr.Text = ""; editingKey = false; link.Start(k); Render();
        }

        void BuildMainView()
        {
            mainView.SetBounds(0, 70, 420, 490); mainView.BackColor = Theme.Bg;
            var card = new CardPanel(); card.SetBounds(24, 10, 372, 210); mainView.Controls.Add(card);
            statusDot.Location = new Point(20, 27); card.Controls.Add(statusDot);
            status.Font = Theme.F(15, true); status.AutoSize = true; status.Location = new Point(38, 16); status.ForeColor = Theme.Text; status.BackColor = Color.Transparent; card.Controls.Add(status);
            L("친구에게 보낼 주소", 9.5f, false, Theme.Muted, 20, 62, card);
            address.Font = new Font("Consolas", 16, FontStyle.Bold); address.AutoSize = false; address.SetBounds(18, 86, 340, 34); address.ForeColor = Theme.Text; address.BackColor = Color.Transparent; card.Controls.Add(address);
            copyBtn.Text = "주소 복사"; copyBtn.Fill = Theme.Accent; copyBtn.Fore = Color.White; copyBtn.SetBounds(20, 140, 332, 46);
            copyBtn.Click += (s, e) =>
            {
                string a; lock (link) a = link.Address;
                if (string.IsNullOrEmpty(a)) return;
                try { Clipboard.SetText(a); copyBtn.Text = "복사했어요"; copyBtn.Fill = Theme.Ok; copyBtn.Fore = Color.FromArgb(5, 6, 10); copyBtn.Invalidate(); } catch { }
                var t = new System.Windows.Forms.Timer { Interval = 1500 };
                t.Tick += (x, y) => { t.Stop(); copyBtn.Text = "주소 복사"; copyBtn.Fill = Theme.Accent; copyBtn.Fore = Color.White; copyBtn.Invalidate(); };
                t.Start();
            };
            card.Controls.Add(copyBtn);

            // 내 PC: 지금 어느 프로그램 · 포트로 보내는지
            var tgt = new CardPanel(); tgt.SetBounds(24, 234, 372, 70); mainView.Controls.Add(tgt);
            L("내 PC", 9, false, Theme.Muted, 16, 12, tgt);
            targetKind.Font = Theme.F(9); targetKind.ForeColor = Theme.Muted; targetKind.AutoSize = true; targetKind.Location = new Point(58, 12); targetKind.BackColor = Color.Transparent; tgt.Controls.Add(targetKind);
            targetV.Font = Theme.F(12, true); targetV.AutoSize = true; targetV.Location = new Point(14, 34); targetV.ForeColor = Theme.Text; targetV.BackColor = Color.Transparent; tgt.Controls.Add(targetV);
            var chg = new PillButton { Text = "바꾸기" }; chg.Font = Theme.F(10, true); chg.SetBounds(276, 17, 80, 36); chg.Click += (s, e) => ShowPick(); tgt.Controls.Add(chg);

            // 작은 상자 3개
            string[] names = { "내 서버", "접속", "플랜" };
            Label[] vals = { serverV, playersV, planV };
            for (int i = 0; i < 3; i++)
            {
                var c = new CardPanel(); c.SetBounds(24 + i * 128, 318, 116, 74); mainView.Controls.Add(c);
                L(names[i], 9, false, Theme.Muted, 14, 12, c);
                var v = vals[i]; v.Font = Theme.F(12, true); v.AutoSize = true; v.Location = new Point(i == 0 ? 30 : 14, 36); v.ForeColor = Theme.Text; v.BackColor = Color.Transparent; c.Controls.Add(v);
                if (i == 0) { serverDot.Location = new Point(14, 43); serverDot.Size = new Size(10, 10); c.Controls.Add(serverDot); }
            }

            // 웹에서 명령어 쓰기 (서버 폴더에서 실행했고 아직 꺼져 있을 때)
            rconCard.SetBounds(24, 406, 372, 70); mainView.Controls.Add(rconCard);
            L("웹에서 명령어 쓰기", 10.5f, true, Theme.Text, 16, 14, rconCard);
            L("켜고 서버를 한 번 다시 켜 주세요", 9, false, Theme.Muted, 16, 40, rconCard);
            rconBtn.Text = "켜기"; rconBtn.Height = 36; rconBtn.SetBounds(276, 17, 80, 36); rconBtn.Font = Theme.F(10, true);
            rconBtn.Click += (s, e) => { var err = link.EnableRcon(); rconBtn.Text = err == null ? "켰어요" : "실패"; rconBtn.Enabled = false; rconBtn.Invalidate(); };
            rconCard.Controls.Add(rconBtn);

            Controls.Add(mainView);
        }

        void BuildPickView()
        {
            pickView.SetBounds(0, 70, 420, 490); pickView.BackColor = Theme.Bg; pickView.Visible = false;
            var card = new CardPanel(); card.SetBounds(24, 10, 372, 460); pickView.Controls.Add(card);
            L("어떤 프로그램을 열까요?", 14, true, Theme.Text, 18, 18, card);
            L("이 PC 에서 돌아가는 프로그램", 9.5f, false, Theme.Muted, 20, 52, card);
            pickList.SetBounds(20, 78, 332, 214); pickList.BackColor = Color.FromArgb(11, 13, 20); pickList.ForeColor = Theme.Text; pickList.BorderStyle = BorderStyle.FixedSingle;
            pickList.Font = new Font("Consolas", 11); pickList.IntegralHeight = false;
            pickList.SelectedIndexChanged += (s, e) => { var t = pickList.SelectedItem as PickItem; if (t != null) pickPort.Text = t.Port.ToString(); };
            pickList.DoubleClick += (s, e) => SavePick();
            card.Controls.Add(pickList);
            L("또는 포트 직접 입력", 9.5f, false, Theme.Muted, 20, 304, card);
            pickPort.SetBounds(20, 328, 332, 30); pickPort.Font = new Font("Consolas", 12); pickPort.BackColor = Color.FromArgb(11, 13, 20); pickPort.ForeColor = Theme.Text; pickPort.BorderStyle = BorderStyle.FixedSingle; pickPort.MaxLength = 5;
            pickPort.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; SavePick(); } };
            card.Controls.Add(pickPort);
            pickErr.SetBounds(20, 362, 332, 20); pickErr.ForeColor = Theme.Bad; pickErr.Font = Theme.F(9); pickErr.BackColor = Color.Transparent; card.Controls.Add(pickErr);
            var cancel = new PillButton { Text = "취소", Fill = Color.FromArgb(35, 37, 58), Fore = Theme.Text }; cancel.SetBounds(20, 392, 120, 46); cancel.Click += (s, e) => HidePick(); card.Controls.Add(cancel);
            var ok = new PillButton { Text = "열기" }; ok.SetBounds(150, 392, 202, 46); ok.Click += (s, e) => SavePick(); card.Controls.Add(ok);
            Controls.Add(pickView);
        }

        class PickItem
        {
            public string Name; public int Port;
            public override string ToString() { return Port.ToString().PadRight(7) + Name; }
        }

        void ShowPick()
        {
            picking = true; pickErr.Text = ""; pickList.Items.Clear(); pickList.Items.Add("찾는 중…");
            int cur; bool udp; lock (link) { cur = link.LocalPort; udp = link.Udp; }
            pickPort.Text = cur > 0 ? cur.ToString() : "";
            mainView.Visible = false; keyView.Visible = false; pickView.Visible = true; change.Visible = false;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                var found = Link.Listening(udp);
                try
                {
                    BeginInvoke((Action)(() =>
                    {
                        pickList.Items.Clear();
                        foreach (var f in found) pickList.Items.Add(new PickItem { Name = f.Item1, Port = f.Item2 });
                        if (found.Count == 0) pickList.Items.Add("돌아가는 프로그램이 없어요");
                    }));
                }
                catch { }
            });
        }
        void HidePick() { picking = false; pickView.Visible = false; Render(); }
        void SavePick()
        {
            int port;
            if (!int.TryParse(pickPort.Text.Trim(), out port) || port < 1 || port > 65535) { pickErr.Text = "1 ~ 65535 사이 숫자를 넣어 주세요."; return; }
            link.SetLocalPort(port);
            HidePick();
        }

        void ShowKey(string err)
        {
            editingKey = true; keyErr.Text = err ?? ""; keyView.Visible = true; mainView.Visible = false; change.Visible = false;
            keyBox.Focus();
        }

        // 포트 → 프로그램 이름 (5초마다 한 번만 찾는다)
        string progName; int progPort; long progAt;
        string ProgramOn(int port)
        {
            if (port != progPort) progName = "확인 중";
            if (port == progPort && Environment.TickCount - progAt < 5000) return progName;
            progPort = port; progAt = Environment.TickCount;
            bool udp; lock (link) udp = link.Udp;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                var hit = Link.Listening(udp).FirstOrDefault(x => x.Item2 == port);
                if (progPort == port) progName = hit != null ? hit.Item1 : "아직 안 켜짐";
            });
            return progName;
        }

        void Render()
        {
            string phase, error, addr, plan; bool? up; List<string> players; bool rcon;
            lock (link) { phase = link.Phase; error = link.Error; addr = link.Address; plan = link.Plan; up = link.ServerUp; players = link.Players; rcon = link.Rcon; }
            if (phase == "need-key") { if (!editingKey) ShowKey(error); return; }
            if (editingKey || picking) return;
            keyView.Visible = false; mainView.Visible = true; change.Visible = true;

            switch (phase)
            {
                case "online": status.Text = "연결됨"; statusDot.Fill = Theme.Ok; break;
                case "connecting": status.Text = "연결 중"; statusDot.Fill = Theme.Accent; break;
                case "offline": status.Text = "다시 연결하는 중"; statusDot.Fill = Theme.Warn; break;
                default: status.Text = "연결할 수 없어요"; statusDot.Fill = Theme.Bad; break;
            }
            statusDot.Invalidate();
            address.Text = phase == "error" ? "" : (addr ?? "-");
            address.Font = new Font("Consolas", (addr ?? "").Length > 24 ? 13 : 16, FontStyle.Bold);
            if (phase == "error") { address.Text = error ?? ""; address.Font = Theme.F(10); address.ForeColor = Theme.Bad; } else address.ForeColor = Theme.Text;
            copyBtn.Enabled = phase == "online" && addr != null;

            serverV.Text = up == null ? "-" : up.Value ? "켜짐" : "꺼짐";
            serverDot.Fill = up == null ? Theme.Line : up.Value ? Theme.Ok : Theme.Bad; serverDot.Invalidate();
            playersV.Text = players != null ? players.Count + "명" : "-";
            planV.Text = plan ?? "-";
            int lp; string kind; lock (link) { lp = link.LocalPort; kind = link.Name; }
            targetV.Text = lp > 0 ? ProgramOn(lp) + " · " + lp : "-";
            targetKind.Text = kind ?? "";

            rconCard.Visible = link.ServerDir != null && !rcon && phase == "online";
            if (tray != null) tray.Text = "Aude Link · " + status.Text;
        }
    }
}
