using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

internal static class ApolloPrintWorkerTest
{
    private const string Job = "{\"ticket_id\":\"ticket-1\",\"attempt_id\":\"0123456789abcdef0123456789abcdef\",\"station\":\"cozinha\",\"queue\":\"fixture\",\"copies\":2,\"lines\":[\"Ação · pão\"]}";

    private static void Require(bool condition, string message)
    {
        if (!condition) throw new InvalidOperationException(message);
    }

    private static void VerifyPairingReply(int code, string body, string expected)
    {
        var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        string token = new string('a', 32) + "." + new string('b', 43);
        try
        {
            var serve = Task.Run(() =>
            {
                using (var client = listener.AcceptTcpClient())
                using (var stream = client.GetStream())
                using (var reader = new StreamReader(stream, Encoding.ASCII, false, 1024, true))
                {
                    client.ReceiveTimeout = 5000;
                    Require(reader.ReadLine() == "GET /api/print-agents/terminal/status HTTP/1.1", "Rota ou método de pareamento divergente.");
                    bool bearer = false;
                    string header;
                    while (!String.IsNullOrEmpty(header = reader.ReadLine()))
                        bearer |= String.Equals(header, "Authorization: Bearer " + token, StringComparison.OrdinalIgnoreCase);
                    Require(bearer, "Bearer não foi encaminhado.");
                    var bytes = Encoding.UTF8.GetBytes(body);
                    var response = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + " Fixture\r\nContent-Type: application/json\r\n"
                        + "Content-Length: " + bytes.Length + "\r\nConnection: close\r\n\r\n");
                    stream.Write(response, 0, response.Length);
                    stream.Write(bytes, 0, bytes.Length);
                }
            });

            var origin = new Uri("http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port);
            InvalidOperationException failure = null;
            try { ApolloPrintWorker.ValidateTerminal(origin, token, "fixture"); }
            catch (InvalidOperationException error) { failure = error; }
            Require(serve.Wait(5000), "Timeout no servidor fictício.");
            if (expected == null) Require(failure == null, "Pareamento de 80 mm autorizado rejeitado.");
            else Require(failure != null && failure.Message.Contains(expected) && !failure.Message.Contains(token)
                && !failure.Message.Contains("diagnostic-fixture-body"), "Diagnóstico incorreto ou com dados sensíveis.");
        }
        finally { listener.Stop(); }
    }

    private static int Main()
    {
        string dir = Path.Combine(Path.GetTempPath(), "apollo-worker-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(dir);
        string pending = Path.Combine(dir, "pending.json");
        try
        {
            string credential = Console.ReadLine();
            if (!String.IsNullOrEmpty(credential))
                Require(ApolloPrintWorker.ReadCredential(credential) == "Apollo-DPAPI-Fixture!", "DPAPI incompatível.");
            foreach (var empty in new[] { new ApolloPrintWorker.Reply(204, ""), new ApolloPrintWorker.Reply(200, "null") })
            {
                var idle = new ApolloPrintWorker("fixture", pending, (path, body) => empty,
                    (queue, lines, name) => { throw new InvalidOperationException("Fila vazia imprimiu."); }, message => { });
                Require(!idle.Step() && !File.Exists(pending), "Fila vazia gerou pendência.");
            }
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start();
            try
            {
                var serve = Task.Run(() =>
                {
                    using (var client = listener.AcceptTcpClient())
                    using (var stream = client.GetStream())
                    {
                        client.ReceiveTimeout = 5000;
                        using (var reader = new StreamReader(stream, Encoding.ASCII, false, 1024, true))
                            while (!String.IsNullOrEmpty(reader.ReadLine())) { }
                        byte[] bytes = Encoding.ASCII.GetBytes("HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n");
                        stream.Write(bytes, 0, bytes.Length);
                    }
                });
                string origin = "http://127.0.0.1:" + ((IPEndPoint)listener.LocalEndpoint).Port;
                var reply = ApolloPrintWorker.Send(new Uri(origin), "fixture", "/next",
                    new Dictionary<string, object>(), message => { });
                Require(serve.Wait(5000) && reply != null && reply.Status == 204, "Transporte HTTP 204 divergente.");
            }
            finally { listener.Stop(); }
            VerifyPairingReply(200, "{\"configured\":true,\"paper\":\"80mm\",\"queue\":\"fixture\"}", null);
            VerifyPairingReply(200, "{\"configured\":true,\"paper\":\"80mm\",\"queue\":\"outra\"}", "fila cadastrada");
            VerifyPairingReply(200, "diagnostic-fixture-body", "JSON incompatível");
            foreach (int code in new[] { 302, 401, 403, 404, 422, 500, 503 })
                VerifyPairingReply(code, "diagnostic-fixture-body", "HTTP " + code);
            var submissions = new List<string>();
            int acknowledgements = 0;
            var worker = new ApolloPrintWorker("fixture", pending, (path, body) =>
            {
                if (path.EndsWith("/next")) return new ApolloPrintWorker.Reply(200, Job);
                Require(path == "/api/print-agents/jobs/ticket-1/result", "Ticket divergente.");
                Require((string)body["outcome"] == "indeterminate", "Confirmação de sucesso indevida.");
                acknowledgements++;
                return acknowledgements == 1 ? null : new ApolloPrintWorker.Reply(200, "{\"ok\":true}");
            }, (queue, lines, name) =>
            {
                submissions.Add(lines[0]);
                Require(lines[1] == "Ação · pão", "Texto UTF-8 divergente.");
                var state = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(pending));
                Require((int)state["started"] == submissions.Count, "Tentativa sem registro durável.");
                if (submissions.Count == 2) throw new IOException("Falha injetada na segunda via.");
            }, message => { });
            Require(worker.Step(), "Trabalho não processado.");
            Require(submissions.Count == 2 && submissions[0] == "VIA 1/2" && submissions[1] == "VIA 2/2", "Vias incorretas.");
            Require(!worker.Step() && File.Exists(pending), "Perda de conexão apagou a pendência.");
            Require(worker.Step() && !File.Exists(pending) && submissions.Count == 2, "Recuperação duplicou o envio.");

            var success = new ApolloPrintWorker("fixture", pending, (path, body) =>
            {
                if (path.EndsWith("/next")) return new ApolloPrintWorker.Reply(200, Job);
                Require((string)body["outcome"] == "spooler_accepted", "Sucesso não confirmado.");
                return new ApolloPrintWorker.Reply(200, "{\"ok\":false}");
            }, (queue, lines, name) => { }, message => { });
            Require(success.Step() && File.Exists(pending), "Pendência de sucesso ausente.");
            try { success.Step(); throw new InvalidOperationException("Resposta inválida foi aceita."); }
            catch (InvalidDataException) { Require(File.Exists(pending), "Confirmação inválida eliminou a pendência."); }

            File.WriteAllText(pending, "{\"station\":null,\"ticket_id\":null,\"attempt_id\":null,\"accepted\":0,\"outcome\":\"indeterminate\"}");
            Require(success.Step() && Directory.GetFiles(dir, "pending.invalid.*.json").Length == 1, "Registro legado não arquivado.");
            Require(ApolloPrintWorker.ReadCredential(ApolloPrintWorker.ProtectCredential("terminal-fixture")) == "terminal-fixture",
                "Credencial nativa não recuperável por DPAPI.");
            int replayPolls = 0;
            var resumed = new ApolloPrintWorker("fixture", pending, (path, body) =>
            {
                Require(!path.EndsWith("/next"), "Consulta de novo trabalho antes de confirmar a pendência.");
                replayPolls++;
                if (replayPolls == 1) throw new InvalidOperationException("Requisição recusada (HTTP 401).");
                return new ApolloPrintWorker.Reply(200, "{\"ok\":true}");
            }, (queue, lines, name) => { throw new InvalidOperationException("Impressão repetida."); }, message => { });
            File.WriteAllText(pending, "{\"ticket_id\":\"ticket-1\",\"attempt_id\":\"0123456789abcdef0123456789abcdef\",\"station\":\"cozinha\",\"accepted\":1,\"started\":2,\"outcome\":\"indeterminate\"}");
            string evidence = File.ReadAllText(pending);
            bool revoked = false;
            try { resumed.Step(); } catch (InvalidOperationException) { revoked = true; }
            Require(revoked && File.ReadAllText(pending) == evidence, "Revogação eliminou a evidência.");
            Require(resumed.Step() && !File.Exists(pending), "Reconciliação após reinício falhou.");
            Console.WriteLine("PASS: DPAPI, HTTP 204, duas vias, falha parcial, reenvio, reinício, revogação e estado legado.");
            return 0;
        }
        finally { Directory.Delete(dir, true); }
    }
}
