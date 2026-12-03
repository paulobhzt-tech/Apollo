using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;

public static class ApolloAgentReceipt
{
    private const int HorizontalMargin = 10;
    private const int VerticalMargin = 8;
    private const int MaximumContentHeight = 1110;
    private const int EpsonMargin = 3;
    // Hundredths of an inch, rounded down from the driver's 72.196 mm printable width.
    public const int EpsonPrintableWidth = 284;
    private const int EpsonMinimumLength = 120;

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

    public static void Submit(string queue, string[] lines, string name, int widthMm)
    {
        SubmitJob(queue, lines, name, widthMm, false);
    }

    public static void SubmitEpsonTmT20X(string queue, string[] lines, string name)
    {
        SubmitJob(queue, lines, name, 80, true);
    }

    private static void SubmitJob(string queue, string[] lines, string name, int widthMm, bool epson)
    {
        using (var doc = new PrintDocument())
        using (var font = new Font("Courier New", 9))
        using (var format = new StringFormat(StringFormatFlags.LineLimit))
        {
            doc.PrinterSettings.PrinterName = queue;
            if (!doc.PrinterSettings.IsValid)
                throw new InvalidOperationException("Fila Windows não instalada.");
            doc.PrinterSettings.Copies = 1;
            doc.DocumentName = name;
            doc.PrintController = new StandardPrintController();
            doc.DefaultPageSettings.Margins = new Margins(HorizontalMargin, HorizontalMargin, VerticalMargin, VerticalMargin);
            ReceiptPage[] pages;
            int printableWidth = 0;
            if (epson)
            {
                doc.DefaultPageSettings.PaperSize = new PaperSize("Apollo TM-T20X 80mm", 315, 1140);
                var reportedWidth = doc.DefaultPageSettings.PrintableArea.Width;
                if (!(reportedWidth > 2 * EpsonMargin))
                    throw new InvalidOperationException("A fila Epson não informou uma largura útil válida.");
                printableWidth = (int)Math.Floor(Math.Min(EpsonPrintableWidth, reportedWidth));
            }
            using (var graphics = epson ? doc.PrinterSettings.CreateMeasurementGraphics(doc.DefaultPageSettings)
                                        : doc.PrinterSettings.CreateMeasurementGraphics())
                pages = epson ? LayoutPages(graphics, font, lines, 80, printableWidth) : Layout(graphics, font, lines, widthMm);

            int pageIndex = 0;
            doc.QueryPageSettings += delegate(object sender, QueryPageSettingsEventArgs args)
            {
                var page = pages[pageIndex];
                args.PageSettings.PaperSize = new PaperSize("Apollo " + widthMm + "mm", page.Width, page.Height);
            };
            doc.PrintPage += delegate(object sender, PrintPageEventArgs args)
            {
                var page = pages[pageIndex++];
                if (epson)
                {
                    args.Graphics.PageUnit = GraphicsUnit.Inch;
                    args.Graphics.DrawString(page.Text, font, Brushes.Black,
                        new RectangleF(EpsonMargin / 100f, EpsonMargin / 100f,
                            (printableWidth - 2 * EpsonMargin) / 100f, (page.Height - 2 * EpsonMargin) / 100f), format);
                }
                else
                {
                    args.Graphics.DrawString(page.Text, font, Brushes.Black,
                        new RectangleF(HorizontalMargin, VerticalMargin, page.Width - 3 * HorizontalMargin,
                            page.Height - 2 * VerticalMargin), format);
                }
                args.HasMorePages = pageIndex < pages.Length;
            };
            doc.Print();
        }
    }
}
