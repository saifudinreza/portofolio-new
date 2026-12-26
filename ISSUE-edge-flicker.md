# Layar kedip hitam saat berkendara di tepi peta / sungai / pojok pulau

**GitHub:** #73 (tertutup sejak 2026-11-05)
**Prioritas:** CRITICAL (stabilitas, terasa seperti crash)
**Kategori:** Performance / Rendering
**Status:** PERBAIKAN SUDAH LIVE, menunggu konfirmasi pemilik (diperbarui 2026-12-27)

## Gejala

- Saat mobil menyusuri pinggir pulau, tepi sungai atau pojok peta, layar berkedip hitam beberapa kali, lalu pulih sendiri.
- Di tengah pulau tidak (atau jarang) terjadi.

## Penyebab

Di kualitas **High**, satu piksel rusak (NaN atau Inf) disebar oleh Bloom ke seluruh layar, sehingga satu frame penuh menjadi hitam.
Begitu piksel itu hilang dari pandangan, layar pulih.

- **Sumber yang ditemukan:** sisi tanah (skirt) di tepi pulau digambar dari dua arah dengan vertex yang sama, sehingga normalnya
  menjadi nol dan `normalize()` di shader menghasilkan NaN.
- **Sumber lain:** kedip masih dilaporkan setelah sumber itu diperbaiki (#75), tetapi tidak berhasil dimunculkan lagi di mesin uji.
  Sumber persisnya belum diketahui.

## Riwayat perbaikan

| PR | Isi | Hasil |
|---|---|---|
| #74 | Auto-quality hanya turun sekali lalu terkunci | Salah penyebab, dibatalkan di #75 |
| #75 | Normal skirt di `src/world/terrain.ts` diarahkan ke luar | Satu sumber NaN hilang; kedip masih dilaporkan |
| #76 | Pass `PixelGuard` sebelum Bloom di `src/world/PostFx.tsx`: piksel NaN/Inf diganti hitam | Piksel rusak dari sumber mana pun tidak bisa menyebar lagi |

## Hasil uji #76

Edge headless, GPU AMD (D3D11), kualitas High, 2026-12-26:

| Uji | Sebelum | Sesudah |
|---|---|---|
| Satu titik NaN disuntikkan | 100% hitam | 4,5% (sama dengan frame normal) |
| Satu titik Inf disuntikkan | 100% hitam | 4,4% (sama dengan frame normal) |

- 43 titik di keliling pulau dan area FALLS: tidak ada frame hitam.
- Mode Auto selama 40 detik di tepi: tier turun sekali (Medium ke Low), tidak bolak-balik, tidak ada frame hitam.
- Bundle di situs live sudah memuat `PixelGuard` (dicek 2026-12-27).

## Kriteria selesai

- [x] Satu piksel NaN/Inf tidak lagi menghitamkan layar.
- [x] Keliling pulau di High tanpa frame hitam (headless).
- [ ] Pemilik menyusuri tepi, muara sungai dan pojok di situs live dengan Quality = High: tidak ada kedip.
- [ ] Diuji di minimal satu HP asli.

## Kalau masih berkedip

Penyebabnya bukan lagi NaN yang disebar Bloom. Buka lagi #73, lalu periksa berurutan:

1. **Pergantian tier di mode Auto.** Sejak #75 tier boleh naik-turun lagi (`AutoQuality` di `src/world/Experience.tsx`, maksimum
   4 kali bolak-balik). Setiap pergantian mengubah ukuran canvas, bayangan, refleksi dan post-processing, jadi bisa terasa macet atau
   berkedip. Kunci Quality ke Medium: kalau kedipnya hilang, ini penyebabnya.
2. **WebGL context lost.** Cari `THREE.WebGLRenderer: Context Lost` di console, atau layar *"The 3D view was interrupted"*.
3. **Artefak N8AO di High.** Bercak gelap yang bergetar di area tertentu, bukan seluruh layar.
