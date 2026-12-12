import io
import qrcode
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.pdfgen import canvas as pdf_canvas
from reportlab.lib.utils import ImageReader

# Test PDF generation
buffer = io.BytesIO()
c = pdf_canvas.Canvas(buffer, pagesize=letter)
width, height = letter

# Title
c.setFont("Helvetica-Bold", 20)
c.drawString(1 * inch, height - 1 * inch, "Test QR Code PDF")

# Generate a test QR code
qr = qrcode.QRCode(
    version=1,
    error_correction=qrcode.constants.ERROR_CORRECT_H,
    box_size=10,
    border=2,
)
qr.add_data("TEST_QR_CODE_123")
qr.make(fit=True)
img = qr.make_image(fill_color="black", back_color="white")

# Save QR to bytes
img_io = io.BytesIO()
img.save(img_io, 'PNG')
img_io.seek(0)

# Try using ImageReader
try:
    img_reader = ImageReader(img_io)
    c.drawImage(img_reader, 1 * inch, height - 4 * inch, width=2 * inch, height=2 * inch)
    print("SUCCESS: ImageReader method worked!")
except Exception as e:
    print(f"FAILED: ImageReader failed: {e}")

c.save()
buffer.seek(0)

# Try saving to file
with open('test_output.pdf', 'wb') as f:
    f.write(buffer.read())

print("SUCCESS: PDF generated successfully: test_output.pdf")
print(f"File size: {len(buffer.getvalue())} bytes")
