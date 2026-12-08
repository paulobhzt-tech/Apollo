using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;

internal sealed class ApolloPrintWorker
{
    internal delegate Reply Post(string path, Dictionary<string, object> body);
    internal delegate void Submit(string queue, string[] lines, string documentName);
    internal sealed class Reply
    {
        internal readonly int Status;
        internal readonly string Content;
        internal readonly string Diagnostic;
        internal Reply(int status, string content, string diagnostic = null)
        {
            Status = status;
            Content = content;
            Diagnostic = diagnostic;
        }
    }

    private static readonly UTF8Encoding Utf8 = new UTF8Encoding(false, true);
    private readonly string queue;
    private readonly string pendingPath;
    private readonly Post post;
    private readonly Submit submit;
    private readonly Action<string> log;

    internal ApolloPrintWorker(string queue, string pendingPath, Post post, Submit submit, Action<string> log)
    {
        this.queue = queue;
        this.pendingPath = pendingPath;
        this.post = post;
        this.submit = submit;
        this.log = log;
    }

    internal bool Step()
    {
        if (File.Exists(pendingPath))
        {
            var pending = ReadObject(File.ReadAllText(pendingPath, Utf8));
            if (IsEmptyLegacy(pending))
            {
                string archive = Path.Combine(Path.GetDirectoryName(pendingPath),
                    "pending.invalid." + Guid.NewGuid().ToString("N") + ".json");
                File.Move(pendingPath, archive);
                log("Pendência vazia legada arquivada sem confirmação.");
                return true;
            }
            ValidatePending(pending);
            var result = post("/api/print-agents/jobs/" + Uri.EscapeDataString((string)pending["ticket_id"]) + "/result",
                new Dictionary<string, object> { { "attempt_id", pending["attempt_id"] },
                    { "station", pending["station"] }, { "outcome", pending["outcome"] } });
            if (result == null) return false;
            if (result.Status != 200 || !Object.Equals(Value(ReadObject(result.Content), "ok"), true))
                throw new InvalidDataException("Confirmação inválida. Pendência preservada.");
            File.Delete(pendingPath);
            return true;
        }

        var response = post("/api/print-agents/jobs/next", new Dictionary<string, object> {
            { "queue", queue }, { "protocol_version", 1 } });
        if (response == null || response.Status == 204) return false;
        if (response.Status != 200) throw new InvalidDataException("Resposta HTTP inesperada na consulta.");
        string content = response.Content.TrimStart('\uFEFF').Trim();
        if (content.Length == 0 || content == "null") return false;

        var job = ReadObject(content);
        object[] lines = Value(job, "lines") as object[];
        int copies = SmallInteger(Value(job, "copies"));
        if (!ValidIdentity(job) || !Object.Equals(Value(job, "queue"), queue) ||
            copies < 1 || copies > 5 || lines == null || lines.Length == 0 || lines.Any(line => !(line is string)))
            throw new InvalidDataException("Trabalho de impressão inválido; confira a tentativa no Apollo.");

        var record = new Dictionary<string, object> { { "ticket_id", job["ticket_id"] },
            { "attempt_id", job["attempt_id"] }, { "station", job["station"] }, { "accepted", 0 },
            { "outcome", "indeterminate" } };
        WritePending(record);
        for (int copy = 1; copy <= copies; copy++)
        {
            record["started"] = copy;
            WritePending(record);
            string via = String.Format(CultureInfo.InvariantCulture, "VIA {0}/{1}", copy, copies);
            try
            {
                submit(queue, new[] { via }.Concat(lines.Cast<string>()).ToArray(),
                    String.Format(CultureInfo.InvariantCulture, "Apollo {0} {1}", job["attempt_id"], copy));
            }
            catch
            {
                log("Impressão indeterminada. Confira a fila e o papel.");
                break;
            }
            record["accepted"] = copy;
            if (copy == copies) record["outcome"] = "spooler_accepted";
            WritePending(record);
        }
        return true;
    }

    private void WritePending(Dictionary<string, object> record) { WriteState(pendingPath, record); }

    internal static void WriteState(string path, Dictionary<string, object> record)
    {
        string temporary = path + ".tmp";
        byte[] bytes = Utf8.GetBytes(new JavaScriptSerializer().Serialize(record));
        using (var stream = File.Open(temporary, FileMode.Create, FileAccess.Write, FileShare.None))
        {
            stream.Write(bytes, 0, bytes.Length);
            stream.Flush(true);
        }
        if (File.Exists(path)) File.Replace(temporary, path, null);
        else File.Move(temporary, path);
    }

    private static bool IsEmptyLegacy(Dictionary<string, object> record)
    {
        return record.Count == 5 && record.ContainsKey("station") && record.ContainsKey("ticket_id")
            && record.ContainsKey("attempt_id") && Value(record, "station") == null
            && Value(record, "ticket_id") == null && Value(record, "attempt_id") == null
            && SmallInteger(Value(record, "accepted")) == 0 && Object.Equals(Value(record, "outcome"), "indeterminate");
    }

    private static void ValidatePending(Dictionary<string, object> record)
    {
        int accepted = SmallInteger(Value(record, "accepted"));
        object start = Value(record, "started");
        int started = SmallInteger(start);
        string outcome = Value(record, "outcome") as string;
        bool progress = accepted >= 0 && accepted <= 5 &&
            ((start == null && accepted == 0) ||
             (started >= 1 && started <= 5 && started >= accepted && started <= accepted + 1));
        if (!ValidIdentity(record) || !progress ||
            (outcome != "indeterminate" && !(outcome == "spooler_accepted" && accepted > 0 && started == accepted)))
            throw new InvalidDataException("pending.json inválido preservado.");
    }

    private static bool ValidIdentity(Dictionary<string, object> row)
    {
        return Matches(Value(row, "ticket_id"), @"\A[A-Za-z0-9_-]{1,100}\z")
            && Matches(Value(row, "attempt_id"), @"\A[0-9a-f]{32}\z")
            && Matches(Value(row, "station"), @"\A[a-z0-9][a-z0-9_-]{0,99}\z");
    }

    private static int SmallInteger(object item)
    {
        return item is int ? (int)item : item is long && (long)item >= 0 && (long)item <= 5 ? (int)(long)item : -1;
    }

    internal static object Value(Dictionary<string, object> row, string key)
    {
        object value;
        return row.TryGetValue(key, out value) ? value : null;
    }

    private static bool Matches(object value, string pattern)
    {
        return value is string && Regex.IsMatch((string)value, pattern, RegexOptions.CultureInvariant);
    }

    internal static Dictionary<string, object> ReadObject(string text)
    {
        var result = new JavaScriptSerializer().DeserializeObject(text.TrimStart('\uFEFF')) as Dictionary<string, object>;
        if (result == null) throw new InvalidDataException("Resposta JSON inválida.");
        return result;
    }

    internal static string ReadCredential(string secret)
    {
        if (!Matches(secret, @"\A(?:[0-9a-fA-F]{2}){1,4096}\z"))
            throw new InvalidDataException("Credencial DPAPI do perfil inválida.");
        byte[] encrypted = new byte[secret.Length / 2];
        for (int i = 0; i < encrypted.Length; i++)
            encrypted[i] = Byte.Parse(secret.Substring(i * 2, 2), NumberStyles.HexNumber, CultureInfo.InvariantCulture);
        byte[] clear = ProtectedData.Unprotect(encrypted, null, DataProtectionScope.CurrentUser);
        try { return Encoding.Unicode.GetString(clear); }
        finally { Array.Clear(clear, 0, clear.Length); }
    }

    internal static Reply Send(Uri origin, string credential, string path, Dictionary<string, object> body, Action<string> log, bool reportFailure = false)
    {
        var request = (HttpWebRequest)WebRequest.Create(new Uri(origin, path));
        request.Method = body == null ? "GET" : "POST";
        request.AllowAutoRedirect = false;
        request.Timeout = 10000;
        request.ReadWriteTimeout = 10000;
        request.Accept = "application/json";
        if (body != null) request.ContentType = "application/json; charset=utf-8";
        if (!String.IsNullOrEmpty(credential))
            request.Headers[HttpRequestHeader.Authorization] = "Bearer " + credential;
        byte[] bytes = body == null ? null : Utf8.GetBytes(new JavaScriptSerializer().Serialize(body));
        try
        {
            if (bytes != null)
            {
                request.ContentLength = bytes.Length;
                using (var stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
            }
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                if (response.StatusCode == HttpStatusCode.NoContent) return new Reply(204, "");
                using (var reader = new StreamReader(response.GetResponseStream(), Utf8, false))
                {
                    char[] buffer = new char[4096];
                    var content = new StringBuilder();
                    int count;
                    while ((count = reader.Read(buffer, 0, buffer.Length)) != 0)
                    {
                        if (content.Length + count > 1048576) throw new InvalidDataException("Resposta do Apollo excede 1 MiB.");
                        content.Append(buffer, 0, count);
                    }
                    return new Reply((int)response.StatusCode, content.ToString());
                }
            }
        }
        catch (WebException error)
        {
            using (var response = error.Response as HttpWebResponse)
            {
                int code = response == null ? 0 : (int)response.StatusCode;
                string diagnostic = DescribeFailure(code, error);
                log(diagnostic);
                if (reportFailure) return new Reply(code, "", diagnostic);
                if (code >= 400 && code < 500 && code != 408 && code != 429)
                    throw new InvalidOperationException(diagnostic);
                return null;
            }
        }
    }

    private static string DescribeFailure(int code, WebException error)
    {
        if (code != 0)
        {
            string detail;
            switch (code)
            {
                case 401: detail = "Credencial ausente, inválida ou terminal revogado."; break;
                case 403: detail = "Acesso recusado pela API ou pelo proxy."; break;
                case 404: detail = "Rota ausente. Confira a origem e a versão da API."; break;
                case 405: detail = "Método recusado. Confira o encaminhamento da rota."; break;
                case 407: detail = "O proxy exige autenticação."; break;
                case 408: detail = "Tempo de resposta HTTP esgotado."; break;
                case 422: detail = "A API rejeitou o formato ou a configuração da requisição."; break;
                case 429: detail = "Limite de requisições atingido."; break;
                default: detail = code >= 500 ? "Falha no servidor ou no proxy." : "Resposta inesperada."; break;
            }
            return "HTTP " + code + ". " + detail;
        }

        string socket = "";
        for (Exception cause = error.InnerException; cause != null; cause = cause.InnerException)
        {
            var network = cause as SocketException;
            if (network == null) continue;
            socket = " · socket " + network.SocketErrorCode;
            break;
        }
        string hint = error.Status == WebExceptionStatus.TrustFailure
            ? " Confira a cadeia e o nome do certificado."
            : error.Status == WebExceptionStatus.SecureChannelFailure
                ? " Confira Schannel, protocolos habilitados e a cadeia TLS no Windows."
                : "";
        // Never emit exception messages, headers, response bodies or credentials.
        return "Sem resposta HTTP (" + error.Status + socket + ")." + hint;
    }

    private const string TerminalStatusPath = "/api/print-agents/terminal/status";

    internal static void ProbeTerminal(Uri origin)
    {
        var response = Send(origin, null, TerminalStatusPath, null, message => { }, true);
        if (response.Status != 401)
            throw new InvalidOperationException("Sondagem HTTPS: " + PairingDiagnostic(response));
        Console.WriteLine("HTTPS e rota do terminal acessíveis (HTTP 401 esperado sem credencial). Política TLS: " + ServicePointManager.SecurityProtocol + ".");
    }

    private static string PairingDiagnostic(Reply response)
    {
        if (response.Diagnostic != null) return response.Diagnostic;
        if (response.Status >= 300 && response.Status < 400)
            return "Redirecionamento recusado (HTTP " + response.Status + "). Confira a origem HTTPS e o proxy.";
        return "Resposta inesperada do endpoint de terminal (HTTP " + response.Status + ").";
    }

    internal static string ProfilePath(string profile)
    {
        if (!Matches(profile, @"\A[A-Za-z0-9_-]{1,40}\z"))
            throw new ArgumentException("Perfil inválido.");
        string home = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if (String.IsNullOrWhiteSpace(home)) throw new InvalidOperationException("LOCALAPPDATA indisponível.");
        string root = Path.Combine(home, "ApolloPrintAgent");
        return profile.Equals("default", StringComparison.OrdinalIgnoreCase) ? root : Path.Combine(root, "profiles", profile);
    }

    internal static Uri ParseOrigin(string value)
    {
        Uri origin;
        if (!Uri.TryCreate(value, UriKind.Absolute, out origin) || origin.Scheme != "https"
            || origin.AbsolutePath != "/" || origin.UserInfo != "" || origin.Query != "" || origin.Fragment != "")
            throw new InvalidOperationException("Origem HTTPS inválida.");
        return origin;
    }

    internal static string ProtectCredential(string secret)
    {
        byte[] clear = Encoding.Unicode.GetBytes(secret);
        try { return BitConverter.ToString(ProtectedData.Protect(clear, null, DataProtectionScope.CurrentUser)).Replace("-", "").ToLowerInvariant(); }
        finally { Array.Clear(clear, 0, clear.Length); }
    }

    internal static void ValidateTerminal(Uri origin, string credential, string queue)
    {
        if (!Matches(credential, @"\A[0-9a-f]{32}\.[A-Za-z0-9_-]{43}\z"))
            throw new ArgumentException("Formato da credencial inválido. Informe a credencial completa gerada no Apollo.");
        var response = Send(origin, credential, TerminalStatusPath, null, message => { }, true);
        if (response.Status != 200)
            throw new InvalidOperationException("Validação do terminal em " + DateTimeOffset.UtcNow.ToString("o")
                + ": " + PairingDiagnostic(response));
        Dictionary<string, object> status;
        try { status = ReadObject(response.Content); }
        catch (Exception error)
        {
            if (!(error is InvalidDataException) && !(error is ArgumentException) && !(error is InvalidOperationException)) throw;
            throw new InvalidOperationException("HTTP 200 recebido com JSON incompatível com o endpoint de terminal.");
        }
        if (!Object.Equals(Value(status, "configured"), true))
            throw new InvalidOperationException("Credencial aceita. A impressora do terminal está inativa ou fora da configuração de 80 mm.");
        if (!Object.Equals(Value(status, "paper"), "80mm"))
            throw new InvalidOperationException("Credencial aceita. Confira a largura de 80 mm no PDV.");
        if (!Object.Equals(Value(status, "queue"), queue))
            throw new InvalidOperationException("Credencial aceita. A fila cadastrada no PDV diverge do nome exato informado no Windows.");
    }

    internal static int Main(string[] args)
    {
        try
        {
            if (args.Length != 2 || args[0] != "--profile" || !Matches(args[1], @"\A[A-Za-z0-9_-]{1,40}\z"))
                throw new ArgumentException("Uso: ApolloPrintWorker --profile NOME");
            string root = ProfilePath(args[1]);
            if (!Directory.Exists(root)) throw new InvalidOperationException("Perfil existente não encontrado.");
            using (File.Open(Path.Combine(root, "worker.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
            {
                var config = ReadObject(File.ReadAllText(Path.Combine(root, "terminal.json"), Utf8));
                Uri origin = ParseOrigin(Value(config, "server") as string);
                string queue = Value(config, "queue") as string;
                object paper = Value(config, "paperWidthMm");
                int width = paper == null ? 80 : paper is int ? (int)paper : 0;
                string receipt = Value(config, "receiptProfile") as string ?? "generic";
                if (String.IsNullOrWhiteSpace(queue) || (width != 58 && width != 80) ||
                    (receipt != "generic" && (receipt != "epson-tm-t20x" || width != 80)))
                    throw new InvalidOperationException("Perfil de impressão inválido.");
                string credential = ReadCredential(Value(config, "secret") as string);
                Action<string> log = message =>
                {
                    try
                    {
                        string file = Path.Combine(root, "agent.log");
                        if (File.Exists(file) && new FileInfo(file).Length > 262144)
                        {
                            File.Delete(file + ".previous");
                            File.Move(file, file + ".previous");
                        }
                        File.AppendAllText(file, DateTimeOffset.UtcNow.ToString("o") + " " + message + Environment.NewLine, Utf8);
                    }
                    catch (IOException) { Console.Error.WriteLine("Não foi possível registrar o estado local."); }
                    catch (UnauthorizedAccessException) { Console.Error.WriteLine("Não foi possível registrar o estado local."); }
                };
                var worker = new ApolloPrintWorker(queue, Path.Combine(root, "pending.json"),
                    (path, body) => Send(origin, credential, path, body, log),
                    (printer, lines, name) =>
                    {
                        if (receipt == "epson-tm-t20x") ApolloAgentReceipt.SubmitEpsonTmT20X(printer, lines, name);
                        else ApolloAgentReceipt.Submit(printer, lines, name, width);
                    }, log);
                log("Worker nativo iniciado.");
                string stop = Path.Combine(root, "stop.request");
                while (!File.Exists(stop))
                    if (!worker.Step()) Thread.Sleep(4000);
                File.Delete(stop);
                log("Worker nativo encerrado por solicitação local.");
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine("Worker interrompido (" + error.GetType().Name + "). Verifique o perfil e a pendência.");
            return 1;
        }
    }
}
