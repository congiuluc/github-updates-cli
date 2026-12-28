using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;

internal static class Program
{
    private static string Quote(string value)
    {
        if (value.Length > 0 && value.All(c => !char.IsWhiteSpace(c) && c != '"'))
            return value;

        var result = new StringBuilder("\"");
        var backslashes = 0;
        foreach (var character in value)
        {
            if (character == '\\')
            {
                backslashes++;
                continue;
            }

            if (character == '"')
            {
                result.Append(new string('\\', backslashes * 2 + 1)).Append('"');
                backslashes = 0;
                continue;
            }

            result.Append(new string('\\', backslashes)).Append(character);
            backslashes = 0;
        }

        return result.Append(new string('\\', backslashes * 2)).Append('"').ToString();
    }

    public static int Main(string[] args)
    {
        var root = AppDomain.CurrentDomain.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var bundledNode = root + Path.DirectorySeparatorChar + "runtime" + Path.DirectorySeparatorChar + "node.exe";
        var node = File.Exists(bundledNode) ? bundledNode : "node.exe";
        var cli = root + Path.DirectorySeparatorChar + "app" + Path.DirectorySeparatorChar +
            "node_modules" + Path.DirectorySeparatorChar + "copilot-changelog-cli" + Path.DirectorySeparatorChar +
            "dist" + Path.DirectorySeparatorChar + "cli.js";
        if (!File.Exists(cli))
        {
            Console.Error.WriteLine("The Copilot Changelog CLI installation is incomplete.");
            return 2;
        }

        var arguments = string.Join(" ", new[] { Quote(cli) }.Concat(args.Select(Quote)));
        try
        {
            using (var process = Process.Start(new ProcessStartInfo
            {
                FileName = node,
                Arguments = arguments,
                UseShellExecute = false,
                WorkingDirectory = Environment.CurrentDirectory
            }))
            {
                if (process == null)
                    return 2;
                process.WaitForExit();
                return process.ExitCode;
            }
        }
        catch (InvalidOperationException error) { return ReportStartFailure(error); }
        catch (System.ComponentModel.Win32Exception error) { return ReportStartFailure(error); }
        catch (IOException error) { return ReportStartFailure(error); }
        catch (ArgumentException error) { return ReportStartFailure(error); }
        catch (System.Security.SecurityException error) { return ReportStartFailure(error); }
    }

    private static int ReportStartFailure(Exception error)
    {
        Console.Error.WriteLine("Unable to start the bundled Node.js runtime: " + error.Message);
        return 2;
    }
}
