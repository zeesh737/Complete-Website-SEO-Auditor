import { copyrightNotice, developerEmail, portfolioUrl } from "./reportBranding";

export async function downloadPdfReport({ title, subtitle, sections, filename, clientDetails = [], scoreValue, scoreLabel = "Score" }) {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const margin = 46;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const width = pageWidth - margin * 2;
  const right = pageWidth - margin;
  let y = 0;
  const safe = (value) => String(value ?? "—")
    .replace(/[–—]/g, "-").replace(/[“”]/g, '"').replace(/[’‘]/g, "'")
    .replace(/→/g, "->").replace(/•/g, "-").replace(/\u00a0/g, " ")
    .replace(/[^\x20-\x7E\n]/g, "");
  const textLines = (value, size, maxWidth) => {
    pdf.setFontSize(size);
    return pdf.splitTextToSize(safe(value), maxWidth);
  };
  const drawHeader = (firstPage = false) => {
    if (firstPage) {
      pdf.setFillColor(23, 23, 32);
      pdf.rect(0, 0, pageWidth, 142, "F");
      pdf.setFillColor(220, 255, 98);
      pdf.rect(0, 0, 7, 142, "F");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(220, 255, 98);
      pdf.text("WEBSITE DISCOVERY & ACCESSIBILITY", margin, 27);
      pdf.setFontSize(22);
      pdf.setTextColor(255, 255, 255);
      const titleLines = textLines(title, 22, scoreValue == null ? width : width - 90);
      pdf.text(titleLines, margin, 57);
      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(9);
      pdf.setTextColor(218, 215, 229);
      const subtitleLines = textLines(subtitle, 9, scoreValue == null ? width : width - 90).slice(0, 2);
      pdf.text(subtitleLines, margin, 68 + titleLines.length * 24);
      if (scoreValue != null) {
        const cx = right - 34, cy = 61;
        const score = Number(scoreValue);
        const scoreColor = score >= 90 ? [0, 160, 92] : score >= 50 ? [224, 137, 20] : [220, 53, 69];
        pdf.setFillColor(247, 245, 250);
        pdf.setDrawColor(...scoreColor);
        pdf.setLineWidth(1.5);
        pdf.circle(cx, cy, 28, "FD");
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(16);
        pdf.setTextColor(...scoreColor);
        pdf.text(String(scoreValue), cx, cy + 5, { align: "center" });
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(6.5);
        pdf.setTextColor(218, 215, 229);
        pdf.text(safe(scoreLabel).toUpperCase(), cx, 106, { align: "center" });
      }
      y = 157;
      if (clientDetails.length) {
        const rowHeight = 40;
        const rows = Math.ceil(clientDetails.length / 2);
        const cardHeight = rows * rowHeight + 18;
        pdf.setFillColor(248, 247, 252);
        pdf.setDrawColor(222, 219, 231);
        pdf.roundedRect(margin, y, width, cardHeight, 9, 9, "FD");
        clientDetails.forEach(([label, value], index) => {
          const col = index % 2;
          const row = Math.floor(index / 2);
          const x = margin + 14 + col * (width / 2);
          const top = y + 17 + row * rowHeight;
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7);
          pdf.setTextColor(105, 65, 232);
          pdf.text(safe(label).toUpperCase(), x, top);
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(9);
          pdf.setTextColor(35, 33, 47);
          const valueLines = textLines(value, 9, width / 2 - 34).slice(0, 2);
          pdf.text(valueLines, x, top + 13);
        });
        y += cardHeight + 10;
      }
    } else {
      y = 48;
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(105, 65, 232);
      pdf.text(safe(title).toUpperCase(), margin, 27);
      pdf.setDrawColor(222, 233, 224);
      pdf.line(margin, 36, right, 36);
    }
  };
  drawHeader(true);
  const newPageIfNeeded = (height) => {
    if (y + height > pageHeight - 48) {
      pdf.addPage();
      drawHeader(false);
    }
  };
  const paragraph = (value, options = {}) => {
    const { size = 9, indent = 0, color = [52, 64, 84], gap = 4, font = "normal" } = options;
    pdf.setFont("helvetica", font);
    pdf.setFontSize(size);
    pdf.setTextColor(...color);
    const lines = pdf.splitTextToSize(safe(value), width - indent);
    const lineHeight = size * 1.42;
    while (lines.length) {
      newPageIfNeeded(lineHeight + gap);
      const available = Math.max(1, Math.floor((pageHeight - 48 - y) / lineHeight));
      const chunk = lines.splice(0, available);
      pdf.text(chunk, margin + indent, y);
      y += chunk.length * lineHeight + (lines.length ? 0 : gap);
    }
  };

  for (const section of sections) {
    newPageIfNeeded(35);
    y += 7;
      pdf.setFillColor(240, 237, 248);
    pdf.roundedRect(margin, y - 11, width, 22, 5, 5, "F");
      pdf.setFillColor(105, 65, 232);
    pdf.roundedRect(margin, y - 11, 3, 22, 1, 1, "F");
    paragraph(section.heading, { size: 10, indent: 10, color: [37, 34, 51], font: "bold", gap: 7 });
    for (const line of section.lines || []) paragraph(line, { indent: 8, gap: 4 });
    if (section.linkUrl && section.linkText) {
      newPageIfNeeded(38);
      const buttonX = margin + 8;
      const buttonY = y - 5;
      const buttonWidth = 252;
      const buttonHeight = 29;
      const label = safe(section.linkText).toUpperCase();
      pdf.setFillColor(220, 255, 98);
      pdf.setDrawColor(186, 216, 79);
      pdf.setLineWidth(1);
      pdf.roundedRect(buttonX, buttonY, buttonWidth, buttonHeight, 5, 5, "FD");
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(9);
      pdf.setTextColor(31, 34, 24);
      const labelX = buttonX + 12;
      const labelY = buttonY + 18;
      pdf.textWithLink(label, labelX, labelY, { url: section.linkUrl });
      pdf.setDrawColor(105, 65, 232);
      pdf.line(labelX, labelY + 2, labelX + pdf.getTextWidth(label), labelY + 2);
      y += buttonHeight + 8;
    }
    if (section.imageData) {
      try {
        const props = pdf.getImageProperties(section.imageData);
        const maxImageWidth = section.portrait ? 150 : Math.min(width - 16, 390);
        const maxImageHeight = section.portrait ? 245 : 220;
        const scale = Math.min(maxImageWidth / props.width, maxImageHeight / props.height);
        const imageWidth = props.width * scale;
        const imageHeight = props.height * scale;
        newPageIfNeeded(imageHeight + 12);
        const imageType = String(section.imageData).startsWith("data:image/png") ? "PNG" : "JPEG";
        const imageX = margin + (width - imageWidth) / 2;
        pdf.addImage(section.imageData, imageType, imageX, y, imageWidth, imageHeight, undefined, "FAST");
        y += imageHeight + 10;
      } catch { paragraph("The Lighthouse page preview could not be embedded in this PDF.", { indent: 8, color: [100, 110, 104] }); }
    }
  }

  const pages = pdf.internal.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    pdf.setPage(page);
    pdf.setFont("helvetica", "normal");
    pdf.setDrawColor(222, 219, 231);
    pdf.line(margin, pageHeight - 36, right, pageHeight - 36);
    pdf.setFontSize(8);
    pdf.setTextColor(111, 107, 125);
    pdf.text(copyrightNotice(), margin, pageHeight - 22);
    pdf.text(`${page} / ${pages}`, right, pageHeight - 22, { align: "right" });
    pdf.setFontSize(7);
    pdf.text(`E-mail: ${developerEmail}`, margin, pageHeight - 10);
    pdf.link(margin, pageHeight - 18, pdf.getTextWidth(`E-mail: ${developerEmail}`), 10, { url: `mailto:${developerEmail}` });
    const portfolioLabel = `Portfolio: ${portfolioUrl}`;
    pdf.text(portfolioLabel, right, pageHeight - 10, { align: "right" });
    pdf.link(right - pdf.getTextWidth(portfolioLabel), pageHeight - 18, pdf.getTextWidth(portfolioLabel), 10, { url: portfolioUrl });
  }
  pdf.save(filename);
}
