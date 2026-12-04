using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Linq;
using System.Collections.Generic;

class Program
{
    static void Require(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
    }

    static Graphics CreateGraphics(Bitmap bitmap)
    {
        bitmap.SetResolution(203, 203);
        return Graphics.FromImage(bitmap);
    }

    static void Main(string[] args)
    {
        const int width = ApolloAgentReceipt.EpsonDriverPrintableWidth;
        Require(width == 283, "Nominal Epson width must round down from 72.1 mm");
        using (var bmp = new Bitmap(640, 2400))
        using (var graphics = CreateGraphics(bmp))
        using (var regular = new Font("Arial", 9 * 203 / 72f, FontStyle.Regular, GraphicsUnit.Pixel))
        using (var bold = new Font("Arial", 9 * 203 / 72f, FontStyle.Bold, GraphicsUnit.Pixel))
        using (var header = new Font("Arial", 11 * 203 / 72f, FontStyle.Bold, GraphicsUnit.Pixel))
        {
            Require(Math.Abs(graphics.DpiX - 203) < 0.1 && Math.Abs(graphics.DpiY - 203) < 0.1, "203 dpi graphics");
            var fonts = new[] {regular, bold, header};
            var fixture = new[] {"VIA 1/2", "Bar/Bebidas", "Mesa 3404 — Bar/Bebidas", "Pedido #4", "1x Limonada",
                "OBS: AÇÃO, LIMÃO, PORÇÃO, AÇÚCAR, CAFÉ, R$ 8,00 — TESTE"};
            var pages = ApolloAgentReceipt.LayoutStyledEpson(graphics, fonts, fixture, width);
            Require(pages.Length == 1, "Short ticket should occupy a single page");
            Require(pages[0].Height < 200, "Short ticket should stay economical");
            Require(String.Concat(pages[0].Blocks.Select(b => b.Text)) == String.Concat(fixture), "Unicode text should be lossless");
            Require(pages[0].Blocks.Take(5).Select(b => b.Style).SequenceEqual(new[]{1,2,1,1,1}) && pages[0].Blocks.Skip(5).All(b => b.Style == 1), "Operational emphasis");
            graphics.Clear(Color.White);
            ApolloAgentReceipt.DrawStyledEpson(graphics, fonts, pages[0], width);
            int black = 0, maxX = 0;
            for (int x = 0; x < bmp.Width; x++)
                for (int y = 0; y < bmp.Height; y++)
                    if (bmp.GetPixel(x,y).R < 40) { black++; maxX = Math.Max(maxX, x); }
            Require(black > 500 && maxX <= Math.Ceiling(width * 2.03), "Contrasted ink must fit the Epson printable area");
            bmp.Clone(new Rectangle(0, 0, 640, (int)Math.Ceiling(pages[0].Height * 2.03)), bmp.PixelFormat)
                .Save(args[0], ImageFormat.Png);
            string hugeNote = "OBS: " + String.Concat(Enumerable.Repeat("ÚLTIMA ação — Limão; cafe\u0301 R$ 8,00 ", 180));
            var large = fixture.Concat(new[]{hugeNote}).ToArray();
            var longPages = ApolloAgentReceipt.LayoutStyledEpson(graphics, fonts, large, 260);
            Require(longPages.Length >= 3, "Long note should wrap and paginate on a narrower driver: " + longPages.Length);
            Require(String.Concat(longPages.SelectMany(p => p.Blocks).Select(b => b.Text)) == String.Concat(large),
                "Long notes must keep all accents and symbols");
            foreach (var page in longPages)
                Require(page.Height >= 120 && page.Height <= 1140 && page.Blocks.All(b => b.Top + b.Height <= page.Height),
                    "Page heights must fit printer limits");
            Console.WriteLine("PASS render 203 dpi: font {0}; black pixels {1}; max x {2}; short length {3} hundredths of an inch; long pages {4}",
                regular.FontFamily.Name, black, maxX, pages[0].Height, longPages.Length);
        }
    }
}
