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
                if (opt.NoUi)
                {
                    // 테스트용: 창 없이 연결만
                    var link = new Link(opt);
                    link.Start(opt.Key ?? Link.Config.Get("token"));
                    Thread.Sleep(opt.Seconds > 0 ? opt.Seconds * 1000 : Timeout.Infinite);
                    return 0;
                }
                // 문제가 생기면 프로그램 옆 aude-link-error.log 에 남긴다
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
                Application.ThreadException += (s, e) => LogError(e.Exception);
                AppDomain.CurrentDomain.UnhandledException += (s, e) => LogError(e.ExceptionObject as Exception);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var form = new MainForm(opt);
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
    partial class Link
    {
        static Link() { Json.MaxJsonLength = int.MaxValue; }
        public static readonly Config Config = new Config();
        readonly string relayHost; readonly int relayPort;
        static readonly JavaScriptSerializer Json = new JavaScriptSerializer();

        // 화면에 보여 줄 상태 (lock(this))
        public string Phase = "need-key"; // need-key · connecting · online · offline · error
        public string Error, Address, Name, Plan, Kind;
        public bool Pro;
        public string Token { get { return token; } }
        bool Game { get { return Kind == "java" || Kind == "bedrock"; } }
        public int LocalPort; public bool Udp;
        public bool? ServerUp; public List<string> Players; public bool Rcon;
        public string ServerDir;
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
            int gen = Interlocked.Increment(ref generation);
            CloseCtl();
            token = key;
            LoadServerDir();
            lock (this) { Phase = "connecting"; Error = null; Address = null; }
            var t = new Thread(() => Run(gen)) { IsBackground = true };
            t.Start();
        }

        /// 앱에서 "내 PC 의 어느 포트로 보낼지" 바꾼다. 바로 적용하고 서버에도 저장
        public void Stop() { Interlocked.Increment(ref generation); CloseCtl(); }

        public void SetLocalPort(int port)
        {
            if (!Pro) return; // 앱에서 포트 고르기는 프로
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
                    list.Add(Tuple.Create(Describe(pid, name, port), port));
                }
            }
            catch { }
            return list.OrderBy(x => x.Item2).ToList();
        }

        static readonly Dictionary<int, string> KnownPorts = new Dictionary<int, string> {
            { 25565, "마인크래프트 서버" }, { 19132, "마인크래프트 베드락" }, { 7777, "테라리아" }, { 2456, "발헤임" }, { 27015, "스팀 게임 서버" },
            { 3306, "MySQL" }, { 5432, "PostgreSQL" }, { 6379, "Redis" }, { 27017, "MongoDB" }, { 1433, "SQL Server" },
            { 80, "웹 서버" }, { 443, "웹 서버 (https)" }, { 8000, "웹 서버" }, { 8080, "웹 서버" }, { 5000, "웹 서버" }, { 3000, "웹 서버" }, { 5173, "웹 개발 서버 (Vite)" }, { 4200, "웹 개발 서버 (Angular)" },
            { 9987, "TeamSpeak" }, { 2333, "Lavalink" }, { 8123, "Home Assistant" }, { 32400, "Plex" },
        };

        /// "node" 대신 "Next.js · my-shop", "java" 대신 "마인크래프트 서버 · paper.jar" 처럼
        static string Describe(int pid, string proc, int port)
        {
            string cmd = null;
            try
            {
                using (var q = new System.Management.ManagementObjectSearcher("SELECT CommandLine FROM Win32_Process WHERE ProcessId=" + pid))
                    foreach (System.Management.ManagementObject o in q.Get()) { cmd = o["CommandLine"] as string; break; }
            }
            catch { }
            string known; KnownPorts.TryGetValue(port, out known);
            string p = proc.ToLowerInvariant(), c = (cmd ?? "").Replace('\\', '/');
            Func<string, string> folder = (path) => { var parts = path.Split('/'); return parts.Length >= 2 ? parts[parts.Length - 2] : path; };
            var argFile = Regex.Matches(c, "\"([^\"]+)\"|(\\S+)").Cast<Match>().Select(m => m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value).ToList();

            if (p == "java" || p == "javaw")
            {
                var jar = argFile.FirstOrDefault(a => a.EndsWith(".jar", StringComparison.OrdinalIgnoreCase));
                string jarName = jar != null ? Path.GetFileName(jar) : null;
                bool mc = port == 25565 || jarName != null && Regex.IsMatch(jarName, "paper|spigot|purpur|forge|fabric|server|velocity|bungee", RegexOptions.IgnoreCase);
                return (mc ? "마인크래프트 서버" : "Java 프로그램") + (jarName != null ? " · " + jarName : "");
            }
            if (p == "node" || p == "bun" || p == "deno")
            {
                var script = argFile.Skip(1).FirstOrDefault(a => !a.StartsWith("-") && (a.Contains("/") || a.EndsWith(".js") || a.EndsWith(".mjs") || a.EndsWith(".ts")));
                string app = script != null ? folder(script) : null;
                if (app == "bin" || app == "dist" || app == "build" || app == "src") app = script != null ? folder(script.Substring(0, script.LastIndexOf('/'))) : null;
                if (c.Contains("node_modules")) { int i = c.IndexOf("node_modules"); string before = c.Substring(0, i).TrimEnd('/'); app = before.Substring(before.LastIndexOf('/') + 1); }
                string tool = c.Contains("/next/") || c.Contains("next dev") || c.Contains("next start") ? "Next.js" : c.Contains("vite") ? "Vite" : c.Contains("nodemon") ? "nodemon" : c.Contains("tsx") ? "tsx" : null;
                string kind = known ?? (tool != null ? "웹 서버" : "Node 프로그램");
                return (tool ?? kind) + (app != null && app.Length > 0 ? " · " + app : "") + (tool != null && known != null ? "" : "");
            }
            if (p.StartsWith("python") || p == "py")
            {
                var script = argFile.Skip(1).FirstOrDefault(a => a.EndsWith(".py"));
                return "Python" + (script != null ? " · " + Path.GetFileName(script) : "") + (known != null ? " (" + known + ")" : "");
            }
            var procNames = new Dictionary<string, string> { { "postgres", "PostgreSQL" }, { "mysqld", "MySQL" }, { "mariadbd", "MariaDB" }, { "redis-server", "Redis" }, { "mongod", "MongoDB" }, { "nginx", "nginx 웹 서버" }, { "httpd", "Apache 웹 서버" }, { "caddy", "Caddy 웹 서버" }, { "docker-proxy", "Docker" }, { "com.docker.backend", "Docker" }, { "obs64", "OBS" }, { "ts3server", "TeamSpeak" } };
            string friendly; if (procNames.TryGetValue(p, out friendly)) return friendly;
            if (p == "bedrock_server") return "마인크래프트 베드락 서버";
            if (p == "terrariaserver") return "테라리아 서버";
            if (p == "valheim_server") return "발헤임 서버";
            if (known != null) return known + " · " + proc;
            try
            {
                var title = System.Diagnostics.Process.GetProcessById(pid).MainWindowTitle;
                if (!string.IsNullOrWhiteSpace(title)) return title.Length > 28 ? title.Substring(0, 28) + "…" : title;
            }
            catch { }
            return proc;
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
                                    Address = S(m, "address"); Name = S(m, "name"); Plan = S(m, "plan"); Kind = S(m, "kind");
                                    Pro = m.ContainsKey("pro") && (bool)m["pro"];
                                    LocalPort = Convert.ToInt32(m["localPort"]); Udp = m.ContainsKey("udp") && (bool)m["udp"];
                                }
                                Event("연결됐어요.");
                                statusT = new Timer(_ => Status(), null, 0, 10000);
                                logT = new Timer(_ => Logs(), null, 1000, 1000);
                            }
                            else if (t == "err")
                            {
                                fatal = true;
                                string msg = S(m, "msg");
                                lock (this) { Error = msg; Phase = "error"; Address = null; }

                            }
                            else if (t == "warn") Event(S(m, "msg"));
                            else if (t == "port" && m.ContainsKey("ok") && (bool)m["ok"]) Event("보낼 곳을 바꿨어요.");
                            else if (t == "open")
                            {
                                string id = S(m, "id"); bool udp = m.ContainsKey("udp") && (bool)m["udp"];
                                ThreadPool.QueueUserWorkItem(_ => { if (udp) OpenUdp(id); else OpenTcp(id); });
                            }
                            else if (t == "rpc")
                            {
                                string id = S(m, "id"), op = S(m, "op");
                                var args = m.ContainsKey("args") ? m["args"] as Dictionary<string, object> : null;
                                ThreadPool.QueueUserWorkItem(_ => HandleRpc(id, op, args));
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
            if (Managed) { SendStdin(command ?? ""); Send(M("t", "cmdres", "id", id, "out", "")); return; }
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
                if (Managed) up = true;
                else if (!Udp)
                {
                    using (var c = new TcpClient())
                    {
                        var ar = c.BeginConnect(IPAddress.Loopback, LocalPort, null, null);
                        up = ar.AsyncWaitHandle.WaitOne(1500) && c.Connected;
                    }
                }
                List<string> players = null;
                int port = 0; string pw = null;
                bool rcon = Game && RconInfo(out port, out pw);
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
                Send(M("t", "status", "server", up, "players", players, "log", ServerDir != null, "rcon", rcon || Managed, "managed", Managed));
            }
            catch { }
        }

        long logPos = -1;
        void Logs()
        {
            try
            {
                if (Managed || procOut.Count > 0) { var outLines = TakeProcOut(); if (outLines.Count > 0) Send(M("t", "log", "lines", outLines.Count > 300 ? outLines.Skip(outLines.Count - 300).ToList() : outLines)); if (Managed) return; }
                if (ServerDir == null || !Game) return;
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

    /// 터널 하나의 카드: 상태 · 주소 · 내 PC(어느 프로그램으로) · 서버 상태
    class TunnelCard : CardPanel
    {
        public readonly Link Link;
        readonly Dot dot = new Dot(), srvDot = new Dot();
        readonly Label status = new Label(), kind = new Label(), address = new Label(), target = new Label(), info = new Label();
        readonly PillButton copy = new PillButton(), change = new PillButton();
        readonly LinkLabel remove = new LinkLabel(), rcon = new LinkLabel(), folder = new LinkLabel();
        public event Action<TunnelCard> PickRequested, RemoveRequested;
        string progName = "확인 중"; int progPort; long progAt;

        public TunnelCard(Link link)
        {
            Link = link; Size = new Size(372, 132); Margin = new Padding(0, 0, 0, 12);
            dot.Location = new Point(18, 21); dot.Size = new Size(10, 10); Controls.Add(dot);
            Lbl(status, 11, true, Theme.Text, 34, 14);
            remove.Text = "빼기"; remove.LinkColor = Theme.Muted; remove.ActiveLinkColor = Theme.Bad; remove.Font = Theme.F(9); remove.AutoSize = true; remove.Location = new Point(322, 15); remove.BackColor = Color.Transparent;
            remove.LinkClicked += (s, e) => { if (RemoveRequested != null) RemoveRequested(this); }; Controls.Add(remove);
            // 서버 폴더: 웹에서 파일 · 백업 · 플러그인 · 켜기/끄기를 쓰려면 고른다
            folder.LinkColor = Theme.Muted; folder.ActiveLinkColor = Theme.Text; folder.Font = Theme.F(9); folder.AutoSize = true; folder.BackColor = Color.Transparent; folder.Location = new Point(200, 15);
            folder.LinkClicked += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog { Description = "서버 폴더를 골라 주세요 (server.properties 가 있는 곳)", ShowNewFolderButton = false })
                {
                    if (Link.ServerDir != null) dlg.SelectedPath = Link.ServerDir;
                    if (dlg.ShowDialog() == DialogResult.OK) Link.SetServerDir(dlg.SelectedPath);
                }
            };
            Controls.Add(folder);

            address.Font = new Font("Consolas", 13, FontStyle.Bold); address.ForeColor = Theme.Text; address.BackColor = Color.Transparent; address.AutoEllipsis = true; address.SetBounds(16, 44, 260, 26); Controls.Add(address);
            copy.Text = "복사"; copy.Fill = Theme.Accent; copy.Fore = Color.White; copy.Font = Theme.F(9.5f, true); copy.SetBounds(282, 40, 74, 32);
            copy.Click += (s, e) =>
            {
                string a; lock (Link) a = Link.Address;
                if (string.IsNullOrEmpty(a)) return;
                try { Clipboard.SetText(a); copy.Text = "복사됨"; copy.Fill = Theme.Ok; copy.Fore = Color.FromArgb(5, 6, 10); copy.Invalidate(); } catch { }
                var t = new System.Windows.Forms.Timer { Interval = 1400 };
                t.Tick += (x, y) => { t.Stop(); copy.Text = "복사"; copy.Fill = Theme.Accent; copy.Fore = Color.White; copy.Invalidate(); };
                t.Start();
            };
            Controls.Add(copy);

            Lbl(target, 10, false, Theme.Muted, 16, 92); target.AutoSize = false; target.AutoEllipsis = true; target.Size = new Size(250, 22);
            change.Text = "바꾸기"; change.Font = Theme.F(9.5f, true); change.SetBounds(282, 84, 74, 32);
            change.Click += (s, e) => { if (PickRequested != null) PickRequested(this); };
            Controls.Add(change);

            rcon.Text = "웹에서 명령어 쓰기 켜기"; rcon.LinkColor = Theme.Accent; rcon.Font = Theme.F(9); rcon.AutoSize = true; rcon.Location = new Point(16, 112); rcon.BackColor = Color.Transparent; rcon.Visible = false;
            rcon.LinkClicked += (s, e) => { var err = Link.EnableRcon(); rcon.Text = err == null ? "켰어요 · 서버를 다시 켜 주세요" : err; rcon.Enabled = false; };
            Controls.Add(rcon);
        }

        void Lbl(Label l, float size, bool bold, Color c, int x, int y)
        {
            l.Font = Theme.F(size, bold); l.ForeColor = c; l.AutoSize = true; l.Location = new Point(x, y); l.BackColor = Color.Transparent; Controls.Add(l);
        }

        string ProgramOn(int port, bool udp)
        {
            if (port != progPort) progName = "확인 중";
            if (port == progPort && Environment.TickCount - progAt < 6000) return progName;
            progPort = port; progAt = Environment.TickCount;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                var hit = Link.Listening(udp).FirstOrDefault(x => x.Item2 == port);
                if (progPort == port) progName = hit != null ? hit.Item1 : "아직 안 켜짐";
            });
            return progName;
        }

        public void Render()
        {
            string phase, error, addr, plan, name; bool? up; List<string> players; bool rcon, pro, udp; int lp;
            lock (Link) { phase = Link.Phase; error = Link.Error; addr = Link.Address; plan = Link.Plan; name = Link.Name; up = Link.ServerUp; players = Link.Players; rcon = Link.Rcon; pro = Link.Pro; udp = Link.Udp; lp = Link.LocalPort; }
            // 연결 + 내 서버를 한 상태로: 열림 · 내 서버 꺼짐 · 연결 중 · 다시 연결하는 중 · 연결할 수 없어요
            switch (phase)
            {
                case "online":
                    if (up == false) { status.Text = "내 서버 꺼짐"; dot.Fill = Theme.Bad; }
                    else { status.Text = "열림" + (players != null ? " · " + players.Count + "명 접속" : ""); dot.Fill = up == true ? Theme.Ok : Theme.Accent; }
                    break;
                case "connecting": status.Text = "연결 중"; dot.Fill = Theme.Accent; break;
                case "offline": status.Text = "다시 연결하는 중"; dot.Fill = Theme.Warn; break;
                default: status.Text = "연결할 수 없어요"; dot.Fill = Theme.Bad; break;
            }
            dot.Invalidate();
            if (phase == "error") { address.Font = Theme.F(9.5f); address.ForeColor = Theme.Bad; address.Text = error ?? ""; }
            else { address.Font = new Font("Consolas", (addr ?? "").Length > 26 ? 11 : 13, FontStyle.Bold); address.ForeColor = Theme.Text; address.Text = addr ?? "-"; }
            copy.Enabled = phase == "online" && addr != null;
            folder.Text = Link.ServerDir != null ? "폴더: " + Path.GetFileName(Link.ServerDir.TrimEnd(Path.DirectorySeparatorChar)) : "서버 폴더 고르기";
            folder.Location = new Point(316 - folder.PreferredWidth, 15);

            target.Text = lp > 0 ? ProgramOn(lp, udp) + " · " + lp : "-";
            change.Text = pro ? "바꾸기" : "프로"; change.Enabled = phase == "online"; change.Invalidate();

            this.rcon.Visible = Link.ServerDir != null && !rcon && phase == "online" && (Link.Kind == "java" || Link.Kind == "bedrock") && this.rcon.Enabled;
        }
    }

    class MainForm : Form
    {
        readonly Args opt;
        readonly List<TunnelCard> cards = new List<TunnelCard>();
        readonly FlowLayoutPanel list = new FlowLayoutPanel();
        readonly Panel keyView = new Panel(), pickView = new Panel();
        readonly TextBox keyBox = new TextBox(), pickPort = new TextBox();
        readonly Label keyErr = new Label(), pickErr = new Label(), pickTitle = new Label();
        readonly ListBox pickList = new ListBox();
        readonly LinkLabel add = new LinkLabel();
        readonly PillButton keyCancel = new PillButton();
        readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer();
        TunnelCard picking;

        public MainForm(Args opt)
        {
            this.opt = opt;
            Text = "Aude Link"; BackColor = Theme.Bg; ForeColor = Theme.Text; Font = Theme.F(10);
            ClientSize = new Size(420, 640); FormBorderStyle = FormBorderStyle.FixedSingle; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            var logo = new PictureBox { Size = new Size(30, 30), Location = new Point(24, 22), SizeMode = PictureBoxSizeMode.Zoom };
            try { logo.Image = Icon.ExtractAssociatedIcon(Application.ExecutablePath).ToBitmap(); } catch { }
            Controls.Add(logo);
            Controls.Add(new Label { Text = "Aude Link", Font = Theme.F(14, true), AutoSize = true, Location = new Point(60, 24), ForeColor = Theme.Text });
            add.Text = "+ 추가"; add.LinkColor = Theme.Accent; add.ActiveLinkColor = Theme.Text; add.Font = Theme.F(10, true); add.AutoSize = true; add.Location = new Point(340, 29);
            add.LinkClicked += (s, e) => ShowKey(null);
            Controls.Add(add);

            list.SetBounds(24, 74, 384, 560); list.FlowDirection = FlowDirection.TopDown; list.WrapContents = false; list.AutoScroll = true; list.BackColor = Theme.Bg;
            Controls.Add(list);
            BuildKeyView(); BuildPickView(); SetupTray();

            // 저장된 키들 (예전 한 개짜리 설정도 읽는다)
            var keys = SavedKeys();
            if (opt.Key != null && opt.Key.Length > 0 && !keys.Contains(opt.Key)) keys.Insert(0, opt.Key);
            var envKey = Environment.GetEnvironmentVariable("AUDE_TUNNEL_TOKEN");
            if (envKey != null && !keys.Contains(envKey)) keys.Add(envKey);
            foreach (var k in keys) AddTunnel(k, false);
            SaveKeys();

            if (opt.Snapshot == null && Link.Config.Get("autostart") != "off") AutoStart(true);
            hidden = opt.Background && cards.Count > 0;

            tick.Interval = 500; tick.Tick += (s, e) => RenderAll(); tick.Start();
            Shown += (s, e) =>
            {
                if (cards.Count == 0) ShowKey(null);
                if (opt.Snapshot != null)
                {
                    if (Environment.GetEnvironmentVariable("AUDE_SNAP_PICK") == "1" && cards.Count > 0) { var pk = new System.Windows.Forms.Timer { Interval = 2500 }; pk.Tick += (x, y) => { pk.Stop(); ShowPick(cards[0], true); }; pk.Start(); }
                    var t = new System.Windows.Forms.Timer { Interval = Math.Max(1, opt.Seconds) * 1000 };
                    t.Tick += (a, b) => { t.Stop(); RenderAll(); Snap(opt.Snapshot); Quit(); };
                    t.Start();
                }
            };
        }

        static List<string> SavedKeys()
        {
            var raw = Link.Config.Get("tokens") ?? Link.Config.Get("token") ?? "";
            return raw.Split(',').Select(x => x.Trim()).Where(x => x.StartsWith("audt_")).Distinct().ToList();
        }
        void SaveKeys() { Link.Config.Set("tokens", string.Join(",", cards.Select(c => c.Link.Token))); Link.Config.Set("token", null); }

        void AddTunnel(string key, bool save)
        {
            if (cards.Any(c => c.Link.Token == key)) return;
            var link = new Link(opt);
            var card = new TunnelCard(link);
            card.PickRequested += c => ShowPick(c, false);
            card.RemoveRequested += c =>
            {
                c.Link.Stop(); cards.Remove(c); list.Controls.Remove(c); SaveKeys();
                if (cards.Count == 0) ShowKey(null);
            };
            cards.Add(card); list.Controls.Add(card);
            link.Start(key);
            if (save) SaveKeys();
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

        // ── 키 넣기 (처음 · + 추가)
        void BuildKeyView()
        {
            keyView.SetBounds(0, 70, 420, 570); keyView.BackColor = Theme.Bg; keyView.Visible = false;
            var card = new CardPanel(); card.SetBounds(24, 4, 372, 260); keyView.Controls.Add(card);
            L("키를 넣어 주세요", 14, true, Theme.Text, 18, 18, card);
            L("대시보드 › Link 에서 복사해요", 9.5f, false, Theme.Muted, 20, 52, card);
            keyBox.SetBounds(20, 88, 332, 30); keyBox.Font = new Font("Consolas", 12); keyBox.BackColor = Color.FromArgb(11, 13, 20); keyBox.ForeColor = Theme.Text; keyBox.BorderStyle = BorderStyle.FixedSingle;
            keyBox.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; AddKey(); } };
            card.Controls.Add(keyBox);
            keyErr.SetBounds(20, 126, 332, 22); keyErr.ForeColor = Theme.Bad; keyErr.Font = Theme.F(9); keyErr.BackColor = Color.Transparent; card.Controls.Add(keyErr);
            keyCancel.Text = "취소"; keyCancel.Fill = Color.FromArgb(35, 37, 58); keyCancel.Fore = Theme.Text; keyCancel.SetBounds(20, 192, 120, 46); keyCancel.Click += (s, e) => HideOverlay(); card.Controls.Add(keyCancel);
            var go = new PillButton { Text = "연결" }; go.SetBounds(150, 192, 202, 46); go.Click += (s, e) => AddKey(); card.Controls.Add(go);
            Controls.Add(keyView);
        }
        void ShowKey(string err)
        {
            keyErr.Text = err ?? ""; keyBox.Text = ""; keyCancel.Visible = cards.Count > 0;
            list.Visible = false; pickView.Visible = false; keyView.Visible = true; add.Visible = false;
            keyBox.Focus();
        }
        void AddKey()
        {
            string k = keyBox.Text.Trim();
            if (!k.StartsWith("audt_")) { keyErr.Text = "키는 audt_ 로 시작해요."; return; }
            if (cards.Any(c => c.Link.Token == k)) { keyErr.Text = "이미 넣은 키예요."; return; }
            AddTunnel(k, true); HideOverlay();
        }

        // ── 어떤 프로그램을 열까요 (프로)
        void BuildPickView()
        {
            pickView.SetBounds(0, 70, 420, 570); pickView.BackColor = Theme.Bg; pickView.Visible = false;
            var card = new CardPanel(); card.SetBounds(24, 4, 372, 520); pickView.Controls.Add(card);
            pickTitle.Text = "어떤 프로그램을 열까요?"; pickTitle.Font = Theme.F(14, true); pickTitle.ForeColor = Theme.Text; pickTitle.AutoSize = true; pickTitle.Location = new Point(18, 18); pickTitle.BackColor = Color.Transparent; card.Controls.Add(pickTitle);
            L("이 PC 에서 돌아가는 프로그램", 9.5f, false, Theme.Muted, 20, 52, card);
            pickList.SetBounds(20, 78, 332, 270); pickList.BackColor = Color.FromArgb(11, 13, 20); pickList.ForeColor = Theme.Text; pickList.BorderStyle = BorderStyle.FixedSingle;
            pickList.Font = Theme.F(10.5f); pickList.IntegralHeight = false; pickList.DrawMode = DrawMode.OwnerDrawFixed; pickList.ItemHeight = 30;
            pickList.DrawItem += (s, e) =>
            {
                if (e.Index < 0) return;
                bool sel = (e.State & DrawItemState.Selected) != 0;
                using (var b = new SolidBrush(sel ? Color.FromArgb(60, 139, 92, 246) : pickList.BackColor)) e.Graphics.FillRectangle(b, e.Bounds);
                var it = pickList.Items[e.Index] as PickItem;
                if (it == null) { TextRenderer.DrawText(e.Graphics, pickList.Items[e.Index].ToString(), pickList.Font, new Rectangle(e.Bounds.X + 10, e.Bounds.Y, e.Bounds.Width - 10, e.Bounds.Height), Theme.Muted, TextFormatFlags.VerticalCenter); return; }
                TextRenderer.DrawText(e.Graphics, it.Port.ToString(), new Font("Consolas", 10.5f, FontStyle.Bold), new Rectangle(e.Bounds.X + 10, e.Bounds.Y, 64, e.Bounds.Height), Theme.Accent, TextFormatFlags.VerticalCenter);
                TextRenderer.DrawText(e.Graphics, it.Name, pickList.Font, new Rectangle(e.Bounds.X + 76, e.Bounds.Y, e.Bounds.Width - 82, e.Bounds.Height), Theme.Text, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
            };
            pickList.SelectedIndexChanged += (s, e) => { var t = pickList.SelectedItem as PickItem; if (t != null) pickPort.Text = t.Port.ToString(); };
            pickList.DoubleClick += (s, e) => SavePick();
            card.Controls.Add(pickList);
            L("또는 포트 직접 입력", 9.5f, false, Theme.Muted, 20, 362, card);
            pickPort.SetBounds(20, 386, 332, 30); pickPort.Font = new Font("Consolas", 12); pickPort.BackColor = Color.FromArgb(11, 13, 20); pickPort.ForeColor = Theme.Text; pickPort.BorderStyle = BorderStyle.FixedSingle; pickPort.MaxLength = 5;
            pickPort.KeyDown += (s, e) => { if (e.KeyCode == Keys.Enter) { e.SuppressKeyPress = true; SavePick(); } };
            card.Controls.Add(pickPort);
            pickErr.SetBounds(20, 420, 332, 20); pickErr.ForeColor = Theme.Bad; pickErr.Font = Theme.F(9); pickErr.BackColor = Color.Transparent; card.Controls.Add(pickErr);
            var cancel = new PillButton { Text = "취소", Fill = Color.FromArgb(35, 37, 58), Fore = Theme.Text }; cancel.SetBounds(20, 452, 120, 46); cancel.Click += (s, e) => HideOverlay(); card.Controls.Add(cancel);
            var ok = new PillButton { Text = "열기" }; ok.SetBounds(150, 452, 202, 46); ok.Click += (s, e) => SavePick(); card.Controls.Add(ok);
            Controls.Add(pickView);
        }

        class PickItem { public string Name; public int Port; public override string ToString() { return Port + " " + Name; } }

        void ShowPick(TunnelCard c, bool force)
        {
            bool pro, udp; int cur; lock (c.Link) { pro = c.Link.Pro; udp = c.Link.Udp; cur = c.Link.LocalPort; }
            if (!pro && !force) { ShowUpsell(); return; }
            picking = c; pickErr.Text = ""; pickList.Items.Clear(); pickList.Items.Add("찾는 중…");
            pickPort.Text = cur > 0 ? cur.ToString() : "";
            list.Visible = false; keyView.Visible = false; pickView.Visible = true; add.Visible = false;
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
        void ShowUpsell()
        {
            // 무료: 보낼 포트는 대시보드에서 정한다. 앱에서 고르기는 프로
            if (MessageBox.Show("앱에서 프로그램 · 포트 고르기는 프로 플랜에서 쓸 수 있어요.\n대시보드를 열까요?", "Aude Link", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes)
                try { System.Diagnostics.Process.Start("https://dash.aude.kr/tunnels"); } catch { }
        }
        void HideOverlay() { picking = null; pickView.Visible = false; keyView.Visible = false; list.Visible = true; add.Visible = true; RenderAll(); }
        void SavePick()
        {
            int port;
            if (picking == null) return;
            if (!int.TryParse(pickPort.Text.Trim(), out port) || port < 1 || port > 65535) { pickErr.Text = "1 ~ 65535 사이 숫자를 넣어 주세요."; return; }
            picking.Link.SetLocalPort(port);
            HideOverlay();
        }

        // ── 트레이 · 백그라운드
        NotifyIcon tray; bool quitting, hidden;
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
                Link.Config.Set("autostart", on ? "on" : "off");
            }
            catch { }
        }

        void SetupTray()
        {
            tray = new NotifyIcon { Icon = Icon, Text = "Aude Link", Visible = true };
            var menu = new ContextMenuStrip();
            menu.Items.Add("열기", null, (s, e) => ShowWindow());
            menu.Items.Add(new ToolStripSeparator());
            var auto = new ToolStripMenuItem("Windows 시작 시 실행") { Checked = AutoStartOn(), CheckOnClick = true };
            auto.CheckedChanged += (s, e) => AutoStart(auto.Checked);
            menu.Items.Add(auto);
            menu.Items.Add("끝내기", null, (s, e) => Quit());
            tray.ContextMenuStrip = menu;
            tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) ShowWindow(); };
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
            try { int on = 1; if (DwmSetWindowAttribute(Handle, 20, ref on, 4) != 0) DwmSetWindowAttribute(Handle, 19, ref on, 4); } catch { }
        }

        void RenderAll()
        {
            foreach (var c in cards) c.Render();
            int on = cards.Count(c => { lock (c.Link) return c.Link.Phase == "online"; });
            if (tray != null) tray.Text = "Aude Link · " + on + " / " + cards.Count + " 열림";
        }
    }
}
