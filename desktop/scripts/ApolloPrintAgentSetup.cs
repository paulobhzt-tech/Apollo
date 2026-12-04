using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

internal static class ApolloPrintAgentSetup
{
    [STAThread]
    private static int Main(string[] args)
    {
        bool quiet = args.Length == 1 && args[0] == "--verify-install";
        string root = Path.Combine(Path.GetTempPath(), "ApolloPrintAgent-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(root);
            string archive = Path.Combine(root, "agent.zip");
            using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream("ApolloPrintAgent.zip"))
            using (FileStream output = File.Create(archive))
                resource.CopyTo(output);
            string contents = Path.Combine(root, "install");
            ZipFile.ExtractToDirectory(archive, contents);
            string powershell = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System),
                @"WindowsPowerShell\v1.0\powershell.exe");
            var info = new ProcessStartInfo(powershell,
                "-NoProfile -File \"" + Path.Combine(contents, "apollo-print-agent-install.ps1") + "\"" + (quiet ? " -NoLaunch" : ""));
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            info.RedirectStandardError = true;
            using (Process installer = Process.Start(info))
            {
                string error = installer.StandardError.ReadToEnd();
                installer.WaitForExit();
                if (installer.ExitCode != 0) throw new InvalidOperationException(error);
            }
            return 0;
        }
        catch (Exception error)
        {
            if (quiet) Console.Error.WriteLine(error.Message);
            else MessageBox.Show(error.Message, "Instalação do Apollo Print Agent", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
        finally
        {
            if (Directory.Exists(root))
            {
                try { Directory.Delete(root, true); }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }
}
