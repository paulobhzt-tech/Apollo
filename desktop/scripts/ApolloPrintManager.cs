using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing.Printing;
using System.IO;
using System.Linq;
using System.Text;
using Microsoft.Win32;

internal static class ApolloPrintManager
{
    internal const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
    internal const string RunPrefix = "ApolloPrintNative-";
    private const string Worker = "ApolloPrintWorker.exe";

    private static int Main(string[] args)
    {
        try
        {
            if (args.Length == 0 || args[0] == "help")
            {
                Console.WriteLine("printers | probe HTTPS | pair PERFIL HTTPS FILA [generic|epson-tm-t20x] | status PERFIL | receipt PERFIL generic|epson-tm-t20x | test-print PERFIL | start PERFIL | stop PERFIL | autostart PERFIL on|off");
                return 0;
            }
            if (args[0] == "printers" && args.Length == 1)
            {
                foreach (string printer in PrinterSettings.InstalledPrinters) Console.WriteLine(printer);
                return 0;
            }
            if (args[0] == "probe")
            {
                RequireCount(args, 2);
                ApolloPrintWorker.ProbeTerminal(ApolloPrintWorker.ParseOrigin(args[1]));
                return 0;
            }
            if (args.Length < 2) throw new ArgumentException("Informe o perfil.");
            string profile = args[1];
            string root = ApolloPrintWorker.ProfilePath(profile);
            switch (args[0])
            {
                case "pair":
                    if (args.Length < 4 || args.Length > 5) throw new ArgumentException("Informe perfil, origem HTTPS e fila.");
                    Pair(root, ApolloPrintWorker.ParseOrigin(args[2]), args[3], args.Length == 5 ? args[4] : "generic");
                    break;
                case "status":
                    RequireCount(args, 2);
                    string config = Path.Combine(root, "terminal.json");
                    Console.WriteLine("Perfil: " + profile + " | pendência: " + File.Exists(Path.Combine(root, "pending.json")));
                    var settings = ApolloPrintWorker.ReadObject(File.ReadAllText(config, Encoding.UTF8));
                    string queue = (string)settings["queue"];
                    ApolloPrintWorker.ValidateTerminal(ApolloPrintWorker.ParseOrigin((string)settings["server"]),
                        ApolloPrintWorker.ReadCredential((string)settings["secret"]), queue);
                    Console.WriteLine("Terminal autorizado. Fila: " + queue);
                    break;
                case "receipt":
                case "test-print":
                    RequireCount(args, args[0] == "receipt" ? 3 : 2);
                    ConfigureReceipt(root, args[0] == "receipt" ? args[2] : null);
                    break;
                case "start":
                    RequireCount(args, 2);
                    using (AcquireIdle(root))
                    {
                        RequireConfigured(root);
                        if (File.Exists(Path.Combine(root, "stop.request")))
                            File.Delete(Path.Combine(root, "stop.request"));
                    }
                    using (var process = Process.Start(new ProcessStartInfo(WorkerPath(), "--profile " + profile)
                    {
                        UseShellExecute = true, WindowStyle = ProcessWindowStyle.Hidden
                    }))
                        Console.WriteLine("Início solicitado. Consulte agent.log para confirmar.");
                    break;
                case "stop":
                    RequireCount(args, 2);
                    RequireConfigured(root);
                    using (File.Open(Path.Combine(root, "stop.request"), FileMode.OpenOrCreate, FileAccess.Write, FileShare.ReadWrite)) { }
                    Console.WriteLine("Parada solicitada. O agente termina a operação em curso antes de sair.");
                    break;
                case "autostart":
                    RequireCount(args, 3);
                    if (args[2] != "on" && args[2] != "off") throw new ArgumentException("Use on ou off.");
                    if (args[2] == "on") RequireConfigured(root);
                    SetStartup(profile, args[2] == "on" ? WorkerPath() : null);
                    Console.WriteLine("Autoinício nativo atualizado. O agendamento legado deve ser tratado separadamente.");
                    break;
                default:
                    throw new ArgumentException("Comando desconhecido.");
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error is ArgumentException || error is InvalidOperationException
                ? error.Message : "Operação interrompida (" + error.GetType().Name + "). Confira o perfil.");
            return 1;
        }
    }

    private static void Pair(string root, Uri origin, string queue, string receipt)
    {
        if (!PrinterSettings.InstalledPrinters.Cast<string>().Contains(queue, StringComparer.Ordinal))
            throw new ArgumentException("Informe o nome exato de uma fila instalada no Windows.");
        if (receipt != "generic" && receipt != "epson-tm-t20x") throw new ArgumentException("Perfil térmico inválido.");
        Directory.CreateDirectory(root);
        using (AcquireIdle(root))
        {
            string config = Path.Combine(root, "terminal.json");
            if (File.Exists(config) || File.Exists(Path.Combine(root, "pending.json")))
                throw new InvalidOperationException("O perfil já existe ou tem pendência. Preserve-o e pareie com outro nome.");
            if (Console.IsInputRedirected) throw new InvalidOperationException("Informe a credencial no console interativo.");
            Console.Write("Credencial do terminal Apollo (entrada oculta): ");
            string token = ReadMasked();
            ApolloPrintWorker.ValidateTerminal(origin, token, queue);
            ApolloPrintWorker.WriteState(config, new Dictionary<string, object> {
                { "server", origin.GetLeftPart(UriPartial.Authority) }, { "queue", queue },
                { "paperWidthMm", 80 }, { "receiptProfile", receipt },
                { "secret", ApolloPrintWorker.ProtectCredential(token) }
            });
            Console.WriteLine("Vínculo validado e salvo com DPAPI.");
        }
    }

    private static void ConfigureReceipt(string root, string selected)
    {
        RequireConfigured(root);
        using (AcquireIdle(root))
        {
            if (File.Exists(Path.Combine(root, "pending.json")))
                throw new InvalidOperationException("Reconcilie a pendência antes de editar o perfil ou imprimir uma amostra.");
            string path = Path.Combine(root, "terminal.json");
            var config = ApolloPrintWorker.ReadObject(File.ReadAllText(path, Encoding.UTF8));
            object paper = ApolloPrintWorker.Value(config, "paperWidthMm");
            int width = paper == null ? 80 : (int)paper;
            string receipt = selected ?? (ApolloPrintWorker.Value(config, "receiptProfile") as string ?? "generic");
            if ((width != 58 && width != 80) || (receipt != "generic" && (receipt != "epson-tm-t20x" || width != 80)))
                throw new ArgumentException("Perfil térmico ou largura inválida.");
            if (selected != null)
            {
                config["receiptProfile"] = receipt;
                ApolloPrintWorker.WriteState(path, config);
                Console.WriteLine("Perfil térmico atualizado.");
                return;
            }
            string queue = (string)config["queue"];
            string[] sample = { "VIA 1/1", "APOLLO · AMOSTRA", "Pedido fictício", "OBS: AÇÃO, PORÇÃO, LIMÃO — TESTE" };
            if (receipt == "epson-tm-t20x") ApolloAgentReceipt.SubmitEpsonTmT20X(queue, sample, "Apollo — amostra");
            else ApolloAgentReceipt.Submit(queue, sample, "Apollo — amostra", width);
            Console.WriteLine("Amostra aceita pelo spooler. Confira o papel.");
        }
    }

    private static string ReadMasked()
    {
        var token = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Escape) throw new InvalidOperationException("Pareamento cancelado.");
            if (key.Key == ConsoleKey.Backspace && token.Length > 0) token.Length--;
            if (!Char.IsControl(key.KeyChar) && token.Length < 101) token.Append(key.KeyChar);
        }
        Console.WriteLine();
        if (token.Length == 0 || token.Length > 100) throw new ArgumentException("Credencial inválida.");
        return token.ToString().Trim();
    }

    internal static FileStream AcquireIdle(string root)
    {
        return File.Open(Path.Combine(root, "worker.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
    }

    private static string WorkerPath()
    {
        string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, Worker);
        if (!File.Exists(path)) throw new InvalidOperationException("Executável do worker ausente.");
        return path;
    }

    private static void RequireCount(string[] args, int count)
    {
        if (args.Length != count) throw new ArgumentException("Quantidade de argumentos inválida.");
    }

    private static void RequireConfigured(string root)
    {
        if (!File.Exists(Path.Combine(root, "terminal.json"))) throw new InvalidOperationException("Perfil não pareado.");
    }

    internal static string StartupCommand(string path, string profile)
    {
        ApolloPrintWorker.ProfilePath(profile);
        string command = "\"" + path + "\" --profile " + profile;
        if (command.Length > 260) throw new ArgumentException("Caminho longo demais para o autoinício do Windows.");
        return command;
    }

    private static void SetStartup(string profile, string path)
    {
        using (var key = Registry.CurrentUser.CreateSubKey(RunKey))
        {
            string name = RunPrefix + profile;
            if (path == null) key.DeleteValue(name, false);
            else key.SetValue(name, StartupCommand(path, profile), RegistryValueKind.String);
        }
    }
}
