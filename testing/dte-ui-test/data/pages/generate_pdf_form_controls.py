# Any copyright is dedicated to the Public Domain.
# https://creativecommons.org/publicdomain/zero/1.0/

"""Create the original PDF form fixture with ReportLab 4.4.9.

Run ``python generate_pdf_form_controls.py [output.pdf]`` to regenerate it.
Field names match the existing GenericPdf selectors.
"""

import argparse
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase.pdfdoc import PDFDictionary, PDFName, PDFString
from reportlab.pdfgen.canvas import Canvas


def generate(output: Path):
    pdf = Canvas(str(output), pagesize=A4, invariant=1, pageCompression=1)
    pdf.setTitle("PDF form controls")
    pdf.setAuthor("Mozilla contributors")
    pdf.setCreator("generate_pdf_form_controls.py (ReportLab 4.4.9)")
    pdf.setSubject(
        "Original synthetic Firefox UI test fixture. CC0 1.0 public-domain dedication."
    )

    _, height = A4
    pdf.setFont("Helvetica-Bold", 20)
    pdf.drawString(54, height - 56, "PDF form controls")
    pdf.setFont("Helvetica", 11)
    pdf.drawString(54, height - 80, "Original form for automated browser tests.")

    form = pdf.acroForm
    form.checkbox(
        name="CB_1",
        tooltip="Test checkbox",
        checked=False,
        x=54,
        y=height - 152,
        size=18,
        buttonStyle="check",
        borderColor=colors.black,
        fillColor=colors.white,
        textColor=colors.black,
        fieldFlags="",
        forceBorder=True,
    )
    pdf.drawString(84, height - 148, "Select this option")

    pdf.drawString(54, height - 208, "Dropdown")
    form.choice(
        name="State",
        tooltip="Test dropdown",
        options=["CA", "NY", "TX"],
        value="TX",
        x=54,
        y=height - 248,
        width=240,
        height=28,
        fontName="Helvetica",
        fontSize=12,
        borderColor=colors.black,
        fillColor=colors.white,
        textColor=colors.black,
        fieldFlags="combo",
        forceBorder=True,
    )

    pdf.drawString(54, height - 304, "Numeric input")
    form.textfield(
        name="ZIP Code",
        tooltip="Numeric input",
        value="",
        x=54,
        y=height - 344,
        width=240,
        height=28,
        fontName="Helvetica",
        fontSize=12,
        maxlen=6,
        borderColor=colors.black,
        fillColor=colors.white,
        textColor=colors.black,
        fieldFlags="doNotScroll",
        forceBorder=True,
    )

    # ReportLab has no textfield parameter for PDF additional actions.
    zip_field = pdf._doc.idToObject[form.fields[-1].name]
    keystroke = PDFDictionary({
        "S": PDFName("JavaScript"),
        "JS": PDFString('AFNumber_Keystroke(0, 1, 0, 0, "", true);'),
    })
    zip_field["AA"] = PDFDictionary({"K": keystroke})

    pdf.drawString(54, height - 400, "Text input")
    form.textfield(
        name="First Name Given Name",
        tooltip="First name",
        value="",
        x=54,
        y=height - 440,
        width=240,
        height=28,
        fontName="Helvetica",
        fontSize=12,
        maxlen=0,  # ReportLab omits /MaxLen for an unbounded field.
        borderColor=colors.black,
        fillColor=colors.white,
        textColor=colors.black,
        fieldFlags="doNotScroll",
        forceBorder=True,
    )

    pdf.setFont("Helvetica", 9)
    pdf.drawString(54, 64, "Original synthetic fixture - CC0 1.0")
    pdf.drawString(
        54, 48, "Recreate with generate_pdf_form_controls.py (ReportLab 4.4.9)."
    )
    pdf.showPage()
    pdf.save()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output",
        nargs="?",
        type=Path,
        default=Path(__file__).with_name("pdf_form_controls.pdf"),
    )
    generate(parser.parse_args().output)
