using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Printing;

public static class ApolloAgentReceipt
{
    private const int HorizontalMargin = 10;
    private const int VerticalMargin = 8;
    private const int MaximumContentHeight = 1110;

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
        int width = (int)Math.Round(widthMm * 100 / 25.4);
        int contentWidth = width - 3 * HorizontalMargin;
        var pages = new List<ReceiptPage>();
        string rest = String.Join("\n", lines);
        if (String.IsNullOrWhiteSpace(rest))
            throw new ArgumentException("O ticket de impressão está vazio.", "lines");

        using (var format = new StringFormat(StringFormatFlags.LineLimit))
        {
            while (rest.Length > 0)
            {
                int characters, lineCount;
                var bounds = graphics.MeasureString(rest, font, new SizeF(contentWidth, MaximumContentHeight),
                    format, out characters, out lineCount);
                if (characters <= 0)
                    throw new InvalidOperationException("Não foi possível paginar o ticket.");
                pages.Add(new ReceiptPage(rest.Substring(0, characters), width,
                    Math.Max(394, (int)Math.Ceiling(bounds.Height) + 30)));
                rest = rest.Substring(characters);
            }
        }
        return pages.ToArray();
    }

    public static void Submit(string queue, string[] lines, string name, int widthMm)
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
                    new RectangleF(HorizontalMargin, VerticalMargin, page.Width - 3 * HorizontalMargin,
                        page.Height - 2 * VerticalMargin), format);
                args.HasMorePages = pageIndex < pages.Length;
            };
            doc.Print();
        }
    }
}
