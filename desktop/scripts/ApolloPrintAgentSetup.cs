using System;
using System.IO;
using System.ComponentModel;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32.SafeHandles;
#if NATIVE_AGENT_CANDIDATE
using Microsoft.Win32;
#endif

internal static class ApolloPrintAgentSetup
{
#if NATIVE_AGENT_CANDIDATE
    private static readonly string[] Files = {
        "ApolloPrintWorker.exe", "ApolloPrintWorker.exe.config", "ApolloPrintManager.exe", "ApolloPrintManager.exe.config", "VERSION.txt", "MANUAL.md", "MATRIZ-EPSON-CONSOLIDADA.md"
    };
    private const string ShortcutName = "Apollo Print Agent Nativo.lnk";
#else
    private const string ShortcutName = "Apollo Print Agent.lnk";
    private static readonly string[] Files = {
        "apollo-print-agent.ps1", "apollo-print-agent-config.ps1", "apollo-print-agent-task.ps1",
        "ApolloAgentReceipt.cs", "VERSION.txt", "MANUAL.md", "MATRIZ-EPSON-CONSOLIDADA.md"
    };
#endif
    private const string ZoneStream = ":Zone.Identifier";
    private const uint GenericRead = 0x80000000;
    private const uint GenericWrite = 0x40000000;
    private const uint ShareRead = 1;
    private const uint CreateAlways = 2;
    private const uint OpenExisting = 3;
    private const int FileNotFound = 2;

    [STAThread]
    private static int Main(string[] args)
    {
        bool quiet = args.Length == 1 && args[0] == "--verify-install";
        try
        {
#if NATIVE_AGENT_CANDIDATE
            if (args.Length == 2 && (args[0] == "--retire" || args[0] == "--verify-retire"))
            {
                quiet = args[0] == "--verify-retire";
                Retire(args[1], quiet);
                return 0;
            }
#endif
            Assembly assembly = Assembly.GetExecutingAssembly();
            string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
            if (String.IsNullOrWhiteSpace(local))
                throw new InvalidOperationException("LOCALAPPDATA indisponível.");
            string zone = ReadZone(assembly.Location);
            string target;
            using (Stream resource = assembly.GetManifestResourceStream("ApolloPrintAgent.zip"))
            using (var archive = new ZipArchive(resource, ZipArchiveMode.Read))
                target = Install(archive, Path.Combine(local, "ApolloPrintAgent"), zone);
            if (!quiet)
            {
                CreateShortcut(target);
#if NATIVE_AGENT_CANDIDATE
                MessageBox.Show("Versão nativa candidata instalada em " + target +
                    ". Abra o Prompt de Comando e use ApolloPrintManager.exe help. O worker oficial continua instalado.",
                    "Apollo Print Agent Nativo", MessageBoxButtons.OK, MessageBoxIcon.Information);
#else
                MessageBox.Show("Arquivos instalados em " + target +
                    ". Abra Apollo Print Agent pelo menu Iniciar. Os scripts seguem a política do Windows PowerShell 5.1.",
                    "Apollo Print Agent", MessageBoxButtons.OK, MessageBoxIcon.Information);
#endif
            }
            return 0;
        }
        catch (Exception error)
        {
            if (quiet)
            {
                using (var writer = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false)))
                    writer.WriteLine(error.Message);
            }
            else MessageBox.Show(error.Message, "Instalação do Apollo Print Agent", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string ReadZone(string executable)
    {
        using (SafeFileHandle handle = CreateFile(executable + ZoneStream, GenericRead, ShareRead, IntPtr.Zero, OpenExisting, 0, IntPtr.Zero))
        {
            if (handle.IsInvalid)
            {
                int error = Marshal.GetLastWin32Error();
                if (error == FileNotFound) return null;
                throw new Win32Exception(error);
            }
            using (var reader = new StreamReader(new FileStream(handle, FileAccess.Read))) return reader.ReadToEnd();
        }
    }

    private static void WriteZone(string destination, string zone)
    {
        using (SafeFileHandle handle = CreateFile(destination + ZoneStream, GenericWrite, 0, IntPtr.Zero, CreateAlways, 0, IntPtr.Zero))
        {
            if (handle.IsInvalid) throw new Win32Exception(Marshal.GetLastWin32Error());
            using (var writer = new StreamWriter(new FileStream(handle, FileAccess.Write))) writer.Write(zone);
        }
    }

    [DllImport("kernel32.dll", EntryPoint = "CreateFileW", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern SafeFileHandle CreateFile(string name, uint access, uint share, IntPtr security,
        uint disposition, uint attributes, IntPtr template);

    private static string Install(ZipArchive archive, string home, string zone)
    {
        string version;
        using (var reader = new StreamReader(OpenPackageFile(archive, "VERSION.txt")))
            version = reader.ReadToEnd().Trim();
#if NATIVE_AGENT_CANDIDATE
        if (!IsNativeVersion(version))
#else
        if (!Regex.IsMatch(version, @"\A[A-Za-z0-9][A-Za-z0-9.-]{0,63}\z") || version.EndsWith(".", StringComparison.Ordinal))
#endif
            throw new InvalidOperationException("Versão inválida no pacote.");
        string versions = Path.Combine(home, "versions");
        Directory.CreateDirectory(versions);
        string target = Path.Combine(versions, version);
        string stage = Path.Combine(versions, ".stage-" + Guid.NewGuid().ToString("N"));
        using (File.Open(Path.Combine(home, "install.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
        {
            CheckWorker(home);
            string profiles = Path.Combine(home, "profiles");
            if (Directory.Exists(profiles))
                foreach (string profile in Directory.EnumerateDirectories(profiles)) CheckWorker(profile);

            if (Directory.Exists(target))
            {
                foreach (string name in Files)
                    using (Stream source = OpenPackageFile(archive, name))
                    using (Stream installed = File.OpenRead(Path.Combine(target, name)))
                    if (Hash(source) != Hash(installed))
                        throw new InvalidOperationException("A versão já existe com arquivos diferentes.");
                return target;
            }

            try
            {
                Directory.CreateDirectory(stage);
                foreach (string name in Files)
                {
                    string destination = Path.Combine(stage, name);
                    using (Stream source = OpenPackageFile(archive, name))
                    using (Stream output = File.Open(destination, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                        source.CopyTo(output);
#if NATIVE_AGENT_CANDIDATE
                    if (zone != null && name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
#else
                    if (zone != null && name.EndsWith(".ps1", StringComparison.OrdinalIgnoreCase))
#endif
                        WriteZone(destination, zone);
                }
                Directory.Move(stage, target);
                return target;
            }
            finally { DeleteTemporary(stage); }
        }
    }

    private static void CheckWorker(string home)
    {
        string path = Path.Combine(home, "worker.lock");
        if (!File.Exists(path)) return;
        try { using (File.Open(path, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) { } }
        catch (IOException)
        {
            throw new InvalidOperationException("Encerre o agente do perfil " + Path.GetFileName(home) + " antes de instalar.");
        }
    }

    private static Stream OpenPackageFile(ZipArchive archive, string name)
    {
        ZipArchiveEntry entry = archive.GetEntry(name);
        if (entry == null) throw new InvalidOperationException("Arquivo ausente no pacote: " + name);
        return entry.Open();
    }

    private static string Hash(Stream stream)
    {
        using (SHA256 hash = SHA256.Create())
            return Convert.ToBase64String(hash.ComputeHash(stream));
    }

    private static void CreateShortcut(string target)
    {
        string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs);
        object shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        object shortcut = shell.GetType().InvokeMember("CreateShortcut", BindingFlags.InvokeMethod,
            null, shell, new object[] { Path.Combine(programs, ShortcutName) });
        Type type = shortcut.GetType();
#if NATIVE_AGENT_CANDIDATE
        type.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] {
            Path.Combine(target, "ApolloPrintManager.exe") });
#else
        type.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut, new object[] {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), @"WindowsPowerShell\v1.0\powershell.exe") });
        type.InvokeMember("Arguments", BindingFlags.SetProperty, null, shortcut, new object[] {
            "-NoProfile -File \"" + Path.Combine(target, "apollo-print-agent-config.ps1") + "\"" });
#endif
        type.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut, new object[] { target });
        type.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
    }

#if NATIVE_AGENT_CANDIDATE
    private static bool IsNativeVersion(string version)
    {
        // P64.36 also shipped before the SHA suffix was standardized.
        return !version.EndsWith(".", StringComparison.Ordinal) &&
            Regex.IsMatch(version, @"\A3\.0\.1-print-native-p64\.(?:36-[a-z0-9][a-z0-9.-]{0,30}|38\.1-[0-9a-f]{12})\z");
    }

    private static FileStream LockWorkerForRetirement(string directory)
    {
        try
        {
            return File.Open(Path.Combine(directory, "worker.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
        }
        catch (IOException error)
        {
            int code = error.HResult & 0xffff;
            if (code != 32 && code != 33) throw;
            throw new InvalidOperationException("WORKER_BUSY: Encerre o agente em execução antes de retirar esta versão.", error);
        }
    }

    private static void Retire(string version, bool quiet)
    {
        if (!IsNativeVersion(version))
            throw new InvalidOperationException("INVALID_NATIVE_VERSION: Informe uma versão nativa válida do Apollo Print Agent.");
        string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if (String.IsNullOrWhiteSpace(local)) throw new InvalidOperationException("LOCALAPPDATA indisponível.");
        string home = Path.Combine(local, "ApolloPrintAgent");
        string target = Path.Combine(home, "versions", version);
        if (!Directory.Exists(target) || (File.GetAttributes(target) & FileAttributes.ReparsePoint) != 0 ||
            !File.Exists(Path.Combine(target, "ApolloPrintManager.exe")))
            throw new InvalidOperationException("Instalação nativa não encontrada.");
        if (!quiet && MessageBox.Show("Retirar a versão " + version + " e conservar perfis e pendências?",
            "Apollo Print Agent Nativo", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        using (File.Open(Path.Combine(home, "install.lock"), FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None))
        {
            var locks = new System.Collections.Generic.List<FileStream>();
            try
            {
                locks.Add(LockWorkerForRetirement(home));
                string profiles = Path.Combine(home, "profiles");
                if (Directory.Exists(profiles))
                    foreach (string profile in Directory.EnumerateDirectories(profiles))
                        locks.Add(LockWorkerForRetirement(profile));

                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                    if (key != null)
                        foreach (string name in key.GetValueNames())
                        {
                            string command = key.GetValue(name) as string;
                            if (command != null && command.IndexOf(target + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) >= 0)
                                throw new InvalidOperationException("AUTOSTART_REGISTERED: Desative o autoinício desta versão antes de retirá-la.");
                        }

                string retired = Path.Combine(home, "retired");
                Directory.CreateDirectory(retired);
                Directory.Move(target, Path.Combine(retired, version + "-" + Guid.NewGuid().ToString("N")));
            }
            finally { foreach (var handle in locks) handle.Dispose(); }
        }
    }
#endif

    private static void DeleteTemporary(string path)
    {
        if (!Directory.Exists(path)) return;
        try { Directory.Delete(path, true); }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}
