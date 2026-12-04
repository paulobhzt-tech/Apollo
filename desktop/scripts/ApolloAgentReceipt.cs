using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;
using System.Drawing.Text;
using System.Globalization;
using System.Text.RegularExpressions;

public static class ApolloAgentReceipt
{
    private const int HorizontalMargin = 10;
    private const int VerticalMargin = 8;
    private const int MaximumContentHeight = 1110;
    private const int EpsonMargin = 3;
    // Legacy layout API uses its original width; the physical Epson path uses the APD6 nominal width.
    public const int EpsonPrintableWidth = 284;
    internal const int EpsonDriverPrintableWidth = 283;
    private const int EpsonMinimumLength = 120;
    private const int EpsonTopMargin = 5;
    private const int EpsonBottomMargin = 12;
    private static readonly Regex ItemQuantity = new Regex(@"^[0-9]+(?:[.,][0-9]+)?x\s", RegexOptions.CultureInvariant);

    public sealed class ReceiptPage
    {
        public string Text { get; private set; }
        public int Width { get; private set; }
        public int Height { get; private set; }

        internal ReceiptPage(string text, int width, int height)
        {
            Text = text;
            Width = width;
            Height = height;
        }
    }

    public static ReceiptPage[] Layout(Graphics graphics, Font font, string[] lines, int widthMm)
    {
        if (widthMm != 58 && widthMm != 80)
            throw new ArgumentOutOfRangeException("widthMm");
        return LayoutPages(graphics, font, lines, widthMm, 0);
    }

    public static ReceiptPage[] LayoutEpsonTmT20X(Graphics graphics, Font font, string[] lines)
    {
        return LayoutPages(graphics, font, lines, 80, EpsonPrintableWidth);
    }

    private static ReceiptPage[] LayoutPages(Graphics graphics, Font font, string[] lines, int widthMm, int printableWidth)
    {
        bool epson = printableWidth > 0;
        int width = (int)Math.Round(widthMm * 100 / 25.4);
        int contentWidth = epson ? printableWidth - 2 * EpsonMargin : width - 3 * HorizontalMargin;
        float unit = epson ? 0.01f : 1f;
        var pages = new List<ReceiptPage>();
        string rest = String.Join("\n", lines);
        if (String.IsNullOrWhiteSpace(rest))
            throw new ArgumentException("O ticket de impressão está vazio.", "lines");

        GraphicsUnit previousUnit = graphics.PageUnit;
        try
        {
            if (epson) graphics.PageUnit = GraphicsUnit.Inch;
            using (var format = new StringFormat(StringFormatFlags.LineLimit))
            {
                while (rest.Length > 0)
                {
                    int characters, lineCount;
                    var bounds = graphics.MeasureString(rest, font, new SizeF(contentWidth * unit, MaximumContentHeight * unit),
                        format, out characters, out lineCount);
                    if (characters <= 0)
                        throw new InvalidOperationException("Não foi possível paginar o ticket.");
                    pages.Add(new ReceiptPage(rest.Substring(0, characters), width,
                        Math.Max(epson ? EpsonMinimumLength : 394, (int)Math.Ceiling(bounds.Height / unit) + (epson ? 20 : 30))));
                    rest = rest.Substring(characters);
                }
            }
        }
        finally
        {
            if (epson) graphics.PageUnit = previousUnit;
        }
        return pages.ToArray();
    }

    internal sealed class EpsonTextBlock
    {
        internal string Text;
        internal int Style;
        internal int Top;
        internal int Height;
    }

    internal sealed class EpsonPage
    {
        internal readonly List<EpsonTextBlock> Blocks = new List<EpsonTextBlock>();
        internal int Height = EpsonMinimumLength;
    }

    internal static Font[] EpsonFonts(float dpi)
    {
        return new[] {
            new Font("Arial", 9 * dpi / 72f, FontStyle.Regular, GraphicsUnit.Pixel),
            new Font("Arial", 9 * dpi / 72f, FontStyle.Bold, GraphicsUnit.Pixel),
            new Font("Arial", 11 * dpi / 72f, FontStyle.Bold, GraphicsUnit.Pixel)
        };
    }

    internal static EpsonPage[] LayoutStyledEpson(Graphics graphics, Font[] fonts, string[] lines, int printableWidth)
    {
        if (lines == null || lines.Length == 0 || String.IsNullOrWhiteSpace(String.Join("", lines)))
            throw new ArgumentException("O ticket de impressão está vazio.", "lines");
        if (printableWidth <= 2 * EpsonMargin)
            throw new ArgumentOutOfRangeException("printableWidth");

        var pages = new List<EpsonPage>();
        var page = new EpsonPage();
        pages.Add(page);
        int top = EpsonTopMargin;
        int limit = EpsonTopMargin + MaximumContentHeight;
        float scaleX = graphics.DpiX / 100f;
        float scaleY = graphics.DpiY / 100f;
        float width = (printableWidth - 2 * EpsonMargin) * scaleX;
        GraphicsUnit previousUnit = graphics.PageUnit;
        TextRenderingHint previousHint = graphics.TextRenderingHint;
        try
        {
            graphics.PageUnit = GraphicsUnit.Pixel;
            graphics.TextRenderingHint = TextRenderingHint.SingleBitPerPixelGridFit;
            using (var format = EpsonLineFormat())
            {
                for (int index = 0; index < lines.Length; index++)
                {
                    string line = lines[index];
                    int style = index == 1 ? 2 : (index < 4 ||
                        line.StartsWith("OBS:", StringComparison.Ordinal) || ItemQuantity.IsMatch(line) ? 1 : 0);
                    Font font = fonts[style];
                    int height = (int)Math.Ceiling(Math.Max(font.GetHeight(graphics),
                        graphics.MeasureString("Ágj", font, PointF.Empty, format).Height) / scaleY) + 2;
                    if (height > MaximumContentHeight)
                        throw new InvalidOperationException("A altura da linha excede o papel.");
                    foreach (string paragraph in line.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n'))
                    {
                        foreach (string row in WrapEpsonLine(graphics, font, format, paragraph, width))
                        {
                            if (top + height > limit)
                            {
                                page = new EpsonPage();
                                pages.Add(page);
                                top = EpsonTopMargin;
                            }
                            page.Blocks.Add(new EpsonTextBlock { Text = row, Style = style, Top = top, Height = height });
                            top += height;
                            page.Height = Math.Max(EpsonMinimumLength, top + EpsonBottomMargin);
                        }
                    }
                }
            }
        }
        finally
        {
            graphics.PageUnit = previousUnit;
            graphics.TextRenderingHint = previousHint;
        }
        return pages.ToArray();
    }

    private static StringFormat EpsonLineFormat()
    {
        var format = StringFormat.GenericTypographic;
        format.FormatFlags = StringFormatFlags.NoWrap | StringFormatFlags.MeasureTrailingSpaces;
        return format;
    }

    private static IEnumerable<string> WrapEpsonLine(Graphics graphics, Font font, StringFormat format,
        string text, float width)
    {
        if (text.Length == 0)
        {
            yield return "";
            yield break;
        }
        int[] starts = StringInfo.ParseCombiningCharacters(text);
        int start = 0;
        while (start < starts.Length)
        {
            int low = start + 1;
            int high = starts.Length;
            int end = start;
            while (low <= high)
            {
                int middle = low + (high - low) / 2;
                int offset = middle == starts.Length ? text.Length : starts[middle];
                string candidate = text.Substring(starts[start], offset - starts[start]);
                if (graphics.MeasureString(candidate, font, PointF.Empty, format).Width <= width)
                {
                    end = middle;
                    low = middle + 1;
                }
                else high = middle - 1;
            }
            if (end == start)
                throw new InvalidOperationException("Um caractere excede a largura útil do papel.");
            if (end < starts.Length)
            {
                for (int boundary = end; boundary > start + 1; boundary--)
                {
                    if (Char.IsWhiteSpace(text, starts[boundary - 1]))
                    {
                        end = boundary;
                        break;
                    }
                }
            }
            int stop = end == starts.Length ? text.Length : starts[end];
            yield return text.Substring(starts[start], stop - starts[start]);
            start = end;
        }
    }

    internal static void DrawStyledEpson(Graphics graphics, Font[] fonts, EpsonPage page, int printableWidth)
    {
        graphics.PageUnit = GraphicsUnit.Pixel;
        graphics.TextRenderingHint = TextRenderingHint.SingleBitPerPixelGridFit;
        float scaleX = graphics.DpiX / 100f;
        float scaleY = graphics.DpiY / 100f;
        float width = (printableWidth - 2 * EpsonMargin) * scaleX;
        using (var format = EpsonLineFormat())
        {
            foreach (var block in page.Blocks)
                graphics.DrawString(block.Text, fonts[block.Style], Brushes.Black,
                    new RectangleF(EpsonMargin * scaleX, block.Top * scaleY, width, block.Height * scaleY), format);
        }
    }

    public static void Submit(string queue, string[] lines, string name, int widthMm)
    {
        using (var doc = CreateDocument(queue, name))
        using (var font = new Font("Courier New", 9))
        using (var format = new StringFormat(StringFormatFlags.LineLimit))
        {
            doc.DefaultPageSettings.Margins = new Margins(HorizontalMargin, HorizontalMargin, VerticalMargin, VerticalMargin);
            ReceiptPage[] pages;
            using (var graphics = doc.PrinterSettings.CreateMeasurementGraphics())
                pages = Layout(graphics, font, lines, widthMm);

            int pageIndex = 0;
            doc.QueryPageSettings += delegate(object sender, QueryPageSettingsEventArgs args)
            {
                var page = pages[pageIndex];
                args.PageSettings.PaperSize = new PaperSize("Apollo " + widthMm + "mm", page.Width, page.Height);
            };
            doc.PrintPage += delegate(object sender, PrintPageEventArgs args)
            {
                var page = pages[pageIndex++];
                args.Graphics.DrawString(page.Text, font, Brushes.Black,
                    new RectangleF(HorizontalMargin, VerticalMargin, page.Width - 3 * HorizontalMargin, page.Height - 2 * VerticalMargin), format);
                args.HasMorePages = pageIndex < pages.Length;
            };
            doc.Print();
        }
    }

    public static void SubmitEpsonTmT20X(string queue, string[] lines, string name)
    {
        using (var doc = CreateDocument(queue, name))
        {
            // Paper dimensions apply to this job. Cutting stays controlled by the installed driver.
            doc.DefaultPageSettings.Margins = new Margins(EpsonMargin, EpsonMargin, EpsonTopMargin, EpsonBottomMargin);
            doc.DefaultPageSettings.PaperSize = new PaperSize("Apollo TM-T20X 80mm", 315, 1140);
            float reportedWidth = doc.DefaultPageSettings.PrintableArea.Width;
            if (!(reportedWidth > 2 * EpsonMargin))
                throw new InvalidOperationException("A fila Epson não informou uma largura útil válida.");
            int printableWidth = (int)Math.Floor(Math.Min(EpsonDriverPrintableWidth, reportedWidth));
            Font[] fonts = null;
            try
            {
                EpsonPage[] pages;
                using (var graphics = doc.PrinterSettings.CreateMeasurementGraphics(doc.DefaultPageSettings))
                {
                    fonts = EpsonFonts(graphics.DpiY);
                    pages = LayoutStyledEpson(graphics, fonts, lines, printableWidth);
                }
                int pageIndex = 0;
                doc.QueryPageSettings += delegate(object sender, QueryPageSettingsEventArgs args)
                {
                    args.PageSettings.PaperSize = new PaperSize("Apollo 80mm", 315, pages[pageIndex].Height);
                };
                doc.PrintPage += delegate(object sender, PrintPageEventArgs args)
                {
                    DrawStyledEpson(args.Graphics, fonts, pages[pageIndex++], printableWidth);
                    args.HasMorePages = pageIndex < pages.Length;
                };
                doc.Print();
            }
            finally
            {
                if (fonts != null) foreach (var font in fonts) font.Dispose();
            }
        }
    }

    private static PrintDocument CreateDocument(string queue, string name)
    {
        var doc = new PrintDocument();
        try
        {
            doc.PrinterSettings.PrinterName = queue;
            if (!doc.PrinterSettings.IsValid)
                throw new InvalidOperationException("Fila Windows não instalada.");
            doc.PrinterSettings.Copies = 1;
            doc.DocumentName = name;
            doc.PrintController = new StandardPrintController();
            return doc;
        }
        catch
        {
            doc.Dispose();
            throw;
        }
    }
}
