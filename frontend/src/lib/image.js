// Shrinks a photo BEFORE uploading: crops to a centred square, scales to at most
// 512x512 and saves as JPEG. A 6 MB camera photo becomes ~60 KB: faster upload,
// less storage, and the server never has to handle huge files.
export async function resizeToJpeg(file, size = 512) {
  const bitmap = await createImageBitmap(file); // also applies the phone's rotation
  const side = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - side) / 2;
  const sy = (bitmap.height - side) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = Math.min(size, side);
  canvas.getContext("2d").drawImage(bitmap, sx, sy, side, side, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("Could not process the image."))),
      "image/jpeg",
      0.85
    )
  );
}
