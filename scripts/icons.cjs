const sharp = require('sharp');
const fs = require('node:fs/promises');

async function generateIcons() {
    const source = 'public/imgs/PersonalWebLogo.png';
    for (const [name, size] of [
        ['favicon-48.png', 48],
        ['apple-touch-icon.png', 180],
        ['icon-192.png', 192],
        ['icon-512.png', 512]
    ]) {
        await sharp(source).resize(size, size).flatten({ background: '#151515' }).png().toFile(`public/${name}`);
    }
    const sizes = [16, 32, 48];
    const images = await Promise.all(sizes.map((size) =>
        sharp(source).resize(size, size).flatten({ background: '#151515' }).png().toBuffer()
    ));
    const header = Buffer.alloc(6 + 16 * sizes.length);
    header.writeUInt16LE(1, 2);
    header.writeUInt16LE(sizes.length, 4);
    let offset = header.length;
    images.forEach((image, index) => {
        const entry = 6 + index * 16;
        header[entry] = sizes[index];
        header[entry + 1] = sizes[index];
        header.writeUInt16LE(1, entry + 4);
        header.writeUInt16LE(32, entry + 6);
        header.writeUInt32LE(image.length, entry + 8);
        header.writeUInt32LE(offset, entry + 12);
        offset += image.length;
    });
    await fs.writeFile('public/favicon.ico', Buffer.concat([header, ...images]));
}

generateIcons().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
