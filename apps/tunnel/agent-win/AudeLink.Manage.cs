// Aude Link: 웹 관리창 작업 (호스팅 서버와 같은 기능을 내 PC 서버에서)
// 파일 · server.properties 설정 · 백업 · 플러그인 · 켜기/끄기. 모든 파일 작업은 고른 서버 폴더 안에서만 한다.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace AudeLink
{
    partial class Link
    {
        // ── 서버 폴더 (터널마다 고를 수 있다)
        public void SetServerDir(string dir)
        {
            ServerDir = string.IsNullOrEmpty(dir) ? null : Path.GetFullPath(dir);
            if (token != null) Config.Set("dir:" + token.Substring(0, Math.Min(token.Length, 16)), ServerDir);
            logPos = -1;
        }
        public void LoadServerDir()
        {
            if (token == null) return;
            var d = Config.Get("dir:" + token.Substring(0, Math.Min(token.Length, 16)));
            if (d != null && Directory.Exists(d)) ServerDir = d;
        }

        string Safe(string rel)
        {
            if (ServerDir == null) throw new Exception("앱에서 [서버 폴더] 를 먼저 골라 주세요.");
            string root = Path.GetFullPath(ServerDir).TrimEnd('\\') + "\\";
            string full = Path.GetFullPath(Path.Combine(root, (rel ?? "").TrimStart('/', '\\').Replace('/', '\\')));
            if (!(full + "\\").StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw new Exception("서버 폴더 밖은 열 수 없어요.");
            return full;
        }
        static string A(Dictionary<string, object> a, string k) { object v; return a != null && a.TryGetValue(k, out v) && v != null ? v.ToString() : null; }

        // ── 내가 켠 서버 (콘솔 입력 · 출력이 바로 이어진다)
        Process proc;
        readonly List<string> procOut = new List<string>();
        public bool Managed { get { try { return proc != null && !proc.HasExited; } catch { return false; } } }

        ProcessStartInfo StartInfo()
        {
            foreach (var bat in new[] { "start.bat", "run.bat", "start.cmd", "run.cmd" })
                if (File.Exists(Path.Combine(ServerDir, bat))) return new ProcessStartInfo("cmd.exe", "/d /c \"\"" + Path.Combine(ServerDir, bat) + "\"\"");
            if (File.Exists(Path.Combine(ServerDir, "bedrock_server.exe"))) return new ProcessStartInfo(Path.Combine(ServerDir, "bedrock_server.exe"));
            var jars = Directory.GetFiles(ServerDir, "*.jar").Select(Path.GetFileName).ToList();
            var jar = jars.FirstOrDefault(j => Regex.IsMatch(j, "paper|purpur|spigot|folia|fabric|forge|server|velocity", RegexOptions.IgnoreCase)) ?? jars.FirstOrDefault();
            if (jar == null) throw new Exception("서버 파일(.jar 또는 start.bat)을 찾지 못했어요.");
            long mem = 2048;
            try { var ci = new Microsoft.VisualBasic.Devices.ComputerInfo(); mem = Math.Max(1024, Math.Min(8192, (long)(ci.TotalPhysicalMemory / 1024 / 1024 / 2))); } catch { }
            return new ProcessStartInfo("java", "-Xms1G -Xmx" + mem + "M -jar \"" + jar + "\" nogui");
        }

        object PowerStart()
        {
            if (Managed) return "이미 켜져 있어요.";
            if (!Udp && PortOpen(LocalPort)) throw new Exception("다른 곳에서 켠 서버가 이미 돌고 있어요. 그 창에서 꺼 주세요.");
            var si = StartInfo();
            si.WorkingDirectory = ServerDir; si.UseShellExecute = false; si.CreateNoWindow = true;
            si.RedirectStandardInput = true; si.RedirectStandardOutput = true; si.RedirectStandardError = true;
            // Windows 콘솔 프로그램은 시스템 인코딩(한국어면 CP949)으로 출력한다
            si.StandardOutputEncoding = Encoding.Default; si.StandardErrorEncoding = Encoding.Default;
            proc = Process.Start(si);
            DataReceivedEventHandler on = (s, e) => { if (e.Data != null) lock (procOut) { procOut.Add(e.Data); if (procOut.Count > 2000) procOut.RemoveRange(0, 500); } };
            proc.OutputDataReceived += on; proc.ErrorDataReceived += on;
            proc.BeginOutputReadLine(); proc.BeginErrorReadLine();
            Event("서버를 켰어요.");
            return "켜는 중이에요.";
        }
        object PowerStop(bool kill)
        {
            if (!Managed) throw new Exception("Aude Link 로 켠 서버만 끌 수 있어요.");
            if (kill) { try { proc.Kill(); } catch { } return "강제로 껐어요."; }
            try { proc.StandardInput.WriteLine(File.Exists(Path.Combine(ServerDir ?? "", "bedrock_server.exe")) ? "stop" : "stop"); proc.StandardInput.Flush(); } catch { }
            if (!proc.WaitForExit(60000)) { try { proc.Kill(); } catch { } }
            Event("서버를 껐어요.");
            return "껐어요.";
        }
        static bool PortOpen(int port)
        {
            try { using (var c = new System.Net.Sockets.TcpClient()) { var ar = c.BeginConnect(IPAddress.Loopback, port, null, null); return ar.AsyncWaitHandle.WaitOne(800) && c.Connected; } } catch { return false; }
        }
        /// 켠 서버의 출력 → 웹 콘솔
        List<string> TakeProcOut() { lock (procOut) { var l = procOut.ToList(); procOut.Clear(); return l; } }
        bool SendStdin(string cmd) { if (!Managed) return false; try { proc.StandardInput.WriteLine(cmd); proc.StandardInput.Flush(); return true; } catch { return false; } }

        // ── 작업 처리
        object Rpc(string op, Dictionary<string, object> a)
        {
            switch (op)
            {
                case "files.list":
                    {
                        var dir = Safe(A(a, "path"));
                        if (!Directory.Exists(dir)) throw new Exception("폴더가 없어요.");
                        var di = new DirectoryInfo(dir);
                        var list = new List<Dictionary<string, object>>();
                        foreach (var d in di.GetDirectories().OrderBy(x => x.Name)) list.Add(M("name", d.Name, "dir", true, "size", 0, "mtime", d.LastWriteTimeUtc.ToString("o")));
                        foreach (var f in di.GetFiles().OrderBy(x => x.Name)) list.Add(M("name", f.Name, "dir", false, "size", f.Length, "mtime", f.LastWriteTimeUtc.ToString("o")));
                        return list;
                    }
                case "files.read":
                    {
                        var f = Safe(A(a, "path"));
                        var fi = new FileInfo(f);
                        if (!fi.Exists) throw new Exception("파일이 없어요.");
                        if (fi.Length > 4 * 1024 * 1024) throw new Exception("4MB 보다 큰 파일은 열 수 없어요.");
                        var b = ReadShared(f);
                        bool binary = b.Take(8000).Any(x => x == 0);
                        return binary ? (object)M("base64", Convert.ToBase64String(b), "binary", true) : M("text", Encoding.UTF8.GetString(b));
                    }
                case "files.write":
                    {
                        var f = Safe(A(a, "path"));
                        Directory.CreateDirectory(Path.GetDirectoryName(f));
                        var b64 = A(a, "base64");
                        if (b64 != null) File.WriteAllBytes(f, Convert.FromBase64String(b64));
                        else File.WriteAllText(f, A(a, "text") ?? "", new UTF8Encoding(false));
                        return "저장했어요.";
                    }
                case "files.delete":
                    {
                        var f = Safe(A(a, "path"));
                        if (f.TrimEnd('\\').Equals(Path.GetFullPath(ServerDir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase)) throw new Exception("서버 폴더 자체는 지울 수 없어요.");
                        if (Directory.Exists(f)) Directory.Delete(f, true); else if (File.Exists(f)) File.Delete(f); else throw new Exception("없어요.");
                        return "지웠어요.";
                    }
                case "files.mkdir": Directory.CreateDirectory(Safe(A(a, "path"))); return "만들었어요.";
                case "files.rename":
                    {
                        var from = Safe(A(a, "from")); var to = Safe(A(a, "to"));
                        if (Directory.Exists(from)) Directory.Move(from, to); else File.Move(from, to);
                        return "바꿨어요.";
                    }
                case "props.get":
                    {
                        var p = Props();
                        if (p.Count == 0 && ServerDir != null && !File.Exists(Path.Combine(ServerDir, "server.properties"))) throw new Exception("server.properties 가 없어요.");
                        return p.ToDictionary(x => x.Key, x => (object)x.Value);
                    }
                case "props.set":
                    {
                        var f = Safe("server.properties");
                        var values = a != null && a.ContainsKey("values") ? a["values"] as Dictionary<string, object> : null;
                        if (values == null) throw new Exception("바꿀 값이 없어요.");
                        var lines = File.Exists(f) ? File.ReadAllLines(f).ToList() : new List<string>();
                        foreach (var kv in values)
                        {
                            if (!Regex.IsMatch(kv.Key, @"^[a-z0-9\.\-]+$")) continue;
                            string v = (kv.Value ?? "").ToString().Replace("\r", "").Replace("\n", "");
                            int i = lines.FindIndex(l => l.StartsWith(kv.Key + "="));
                            if (i >= 0) lines[i] = kv.Key + "=" + v; else lines.Add(kv.Key + "=" + v);
                        }
                        File.WriteAllLines(f, lines);
                        return "저장했어요. 서버를 다시 켜면 적용돼요.";
                    }
                case "backups.list":
                    {
                        var dir = Safe("aude-backups");
                        if (!Directory.Exists(dir)) return new List<object>();
                        return new DirectoryInfo(dir).GetFiles("*.zip").OrderByDescending(x => x.LastWriteTimeUtc)
                            .Select(x => (object)M("name", x.Name, "size", x.Length, "mtime", x.LastWriteTimeUtc.ToString("o"))).ToList();
                    }
                case "backups.create":
                    {
                        if (Managed) { SendStdin("save-off"); SendStdin("save-all"); Thread.Sleep(3000); }
                        try
                        {
                            var dir = Safe("aude-backups"); Directory.CreateDirectory(dir);
                            var name = DateTime.Now.ToString("yyyyMMdd-HHmmss") + ".zip";
                            var root = Path.GetFullPath(ServerDir).TrimEnd('\\') + "\\";
                            using (var zip = ZipFile.Open(Path.Combine(dir, name), ZipArchiveMode.Create))
                            {
                                foreach (var file in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
                                {
                                    var rel = file.Substring(root.Length);
                                    if (rel.StartsWith("aude-backups", StringComparison.OrdinalIgnoreCase) || rel.EndsWith("session.lock") || rel.StartsWith("logs\\")) continue;
                                    try { var e = zip.CreateEntry(rel.Replace('\\', '/'), CompressionLevel.Fastest); using (var src = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (var dst = e.Open()) src.CopyTo(dst); } catch { }
                                }
                            }
                            // 10개만 남긴다
                            foreach (var old in new DirectoryInfo(dir).GetFiles("*.zip").OrderByDescending(x => x.LastWriteTimeUtc).Skip(10)) try { old.Delete(); } catch { }
                            return name;
                        }
                        finally { if (Managed) SendStdin("save-on"); }
                    }
                case "backups.delete":
                    {
                        var n = Path.GetFileName(A(a, "name") ?? "");
                        var f = Safe("aude-backups/" + n);
                        if (!File.Exists(f)) throw new Exception("없어요.");
                        File.Delete(f); return "지웠어요.";
                    }
                case "backups.restore":
                    {
                        if (Managed || (!Udp && PortOpen(LocalPort))) throw new Exception("서버를 끈 뒤에 되돌려 주세요.");
                        var n = Path.GetFileName(A(a, "name") ?? "");
                        var f = Safe("aude-backups/" + n);
                        if (!File.Exists(f)) throw new Exception("없어요.");
                        var root = Path.GetFullPath(ServerDir).TrimEnd('\\') + "\\";
                        using (var zip = ZipFile.OpenRead(f))
                            foreach (var e in zip.Entries)
                            {
                                if (string.IsNullOrEmpty(e.Name)) continue;
                                var dst = Path.GetFullPath(Path.Combine(root, e.FullName.Replace('/', '\\')));
                                if (!dst.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue;
                                Directory.CreateDirectory(Path.GetDirectoryName(dst));
                                e.ExtractToFile(dst, true);
                            }
                        return "되돌렸어요.";
                    }
                case "plugins.list":
                    {
                        var dir = Safe("plugins");
                        if (!Directory.Exists(dir)) return new List<object>();
                        return new DirectoryInfo(dir).GetFiles("*.jar").OrderBy(x => x.Name).Select(x => (object)M("name", x.Name, "size", x.Length)).ToList();
                    }
                case "plugins.install":
                    {
                        var url = A(a, "url") ?? "";
                        var host = new Uri(url).Host.ToLowerInvariant();
                        if (!new Uri(url).Scheme.Equals("https") || !(host == "cdn.modrinth.com" || host == "hangarcdn.papermc.io")) throw new Exception("허용되지 않은 주소예요.");
                        var name = Path.GetFileName(A(a, "filename") ?? "");
                        if (!name.EndsWith(".jar", StringComparison.OrdinalIgnoreCase)) throw new Exception("jar 파일만 설치할 수 있어요.");
                        var dir = Safe("plugins"); Directory.CreateDirectory(dir);
                        ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
                        using (var wc = new WebClient()) { wc.Headers.Add("User-Agent", "AudeLink/" + Program.Version); wc.DownloadFile(url, Path.Combine(dir, name)); }
                        return "설치했어요. 서버를 다시 켜면 적용돼요.";
                    }
                case "plugins.remove":
                    {
                        var f = Safe("plugins/" + Path.GetFileName(A(a, "name") ?? ""));
                        if (!File.Exists(f)) throw new Exception("없어요.");
                        File.Delete(f); return "지웠어요. 서버를 다시 켜면 적용돼요.";
                    }
                case "power.start": return PowerStart();
                case "power.stop": return PowerStop(false);
                case "power.kill": return PowerStop(true);
                case "power.restart": if (Managed) PowerStop(false); return PowerStart();
            }
            throw new Exception("지원하지 않는 작업이에요.");
        }

        static byte[] ReadShared(string f)
        {
            using (var s = new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) using (var m = new MemoryStream()) { s.CopyTo(m); return m.ToArray(); }
        }

        void HandleRpc(string id, string op, Dictionary<string, object> args)
        {
            try { Send(M("t", "rpcres", "id", id, "result", Rpc(op, args))); }
            catch (Exception e) { Send(M("t", "rpcres", "id", id, "error", e.Message)); }
        }
    }
}
