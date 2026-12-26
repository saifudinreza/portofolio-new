# Layar kedip hitam saat berkendara di tepi peta / sungai / pojok pulau

**Prioritas:** CRITICAL (stabilitas, terasa seperti crash)
**Kategori:** Performance / Rendering
**Status:** INVESTIGASI (hasil di bawah dari membaca kode, belum dibuktikan di browser)

## Gejala

- Saat mobil menyusuri pinggir pulau, tepi sungai atau pojok peta, layar berkedip hitam/kosong beberapa kali.
- Rasanya seperti game crash, lalu pulih sendiri.
- Di tengah pulau tidak (atau jarang) terjadi.

## Penyebab (dugaan, diurutkan dari yang paling mungkin)

### 1. Auto-quality naik-turun tier, dan setiap pergantian tier membangun ulang render (penyebab utama)

Kode terkait:

- [src/world/Experience.tsx](src/world/Experience.tsx) `AutoQuality`: `PerformanceMonitor` dengan `bounds [48, 58]` dan `flipflops={4}`.
  FPS rata-rata < 48 menurunkan tier, FPS > 58 menaikkan tier. Baru berhenti setelah 4 kali bolak-balik.
- [src/store.ts](src/store.ts) `quality` default `'auto'`, di desktop mulai dari `medium`.

Kenapa di tepi:

- Kamera mengikuti mobil dengan offset tetap `(4, 14, 14)` ([src/world/Car.tsx](src/world/Car.tsx)). Di tepi atau pojok, kamera
  melayang di atas laut dan frame berisi laut 420×420 dengan shader per piksel, kubah langit, cincin karang (instanced),
  air terjun dan busa transparan di muara sungai, plus sebagian besar pulau (rumput, pohon). Frame jadi lebih berat, FPS turun.
- FPS turun di bawah 48, lalu tier turun. Kembali ke area yang lebih ringan, FPS naik di atas 58, lalu tier naik lagi.
  Menyusuri tepi membuat siklus ini berulang.

Kenapa terlihat seperti kedip hitam: pergantian tier bukan sekadar ganti angka. Sekaligus terjadi:

| Yang berubah | Lokasi | Efek di layar |
|---|---|---|
| DPR canvas 1 ↔ 1.25 ↔ 1.75 | `Scene.tsx` `dpr={[1, MAX_DPR[tier]]}` | canvas di-resize, buffer gambar dikosongkan, 1+ frame kosong |
| `PostFx` (EffectComposer + N8AO + Bloom + SMAA) dipasang/dilepas | `Experience.tsx` `tier === 'high'` | render target baru, shader dikompilasi, frame hitam/kosong saat mount |
| `castShadow` matahari on/off | `Environment.tsx` `Lights` | semua material dikompilasi ulang, macet ratusan ms |
| `EnvLighting` dipasang/dilepas | `Experience.tsx` `tier !== 'low'` | env map dibangun ulang, material dikompilasi ulang |
| Jumlah rumput, alang-alang, semak, kunang-kunang, hujan | Grass, River, Details, Decor, Rain | buffer diubah, fireflies dibuat ulang |

Lingkaran setan: macet karena kompilasi shader membuat FPS rata-rata anjlok, sehingga monitor menurunkan tier lagi.
Jadi satu kali lewat tepi bisa memicu beberapa kedip berturut-turut sampai `flipflops` habis (4 kali).

### 2. WebGL context lost (kemungkinan kecil, perlu dicek)

- Kalau GPU kehabisan memori atau driver reset, browser mematikan konteks WebGL. Handler di `Scene.tsx` menampilkan layar
  *"The 3D view was interrupted"*.
- PROGRESS.md mencatat masih ada kebocoran kecil, +1 tekstur GPU setiap tier naik Low → Medium. Kecil, tapi pergantian
  tier yang berulang menambah tekanan memori.
- Jika yang terlihat layar pesan itu, bukan sekadar kedip, berarti penyebabnya ini.

### 3. Artefak N8AO di tier High (lokal, bukan satu layar)

- Ambient occlusion setengah resolusi bisa membuat bercak gelap yang bergetar di batas kedalaman tajam: tepi tebing ke laut,
  permukaan air transparan yang tidak menulis depth.
- Ini menimbulkan bayangan gelap yang berkedip di area tertentu, bukan seluruh layar hitam.

### Sudah dicek, bukan penyebab

- Kamera menembus geometri: tinggi kamera ≥ 14 m dan `near = 0.5`, jadi tidak mungkin terpotong.
- Celah langit: `scene.background` berwarna langit, kubah langit mengikuti kamera dengan radius 150 di bawah `far = 200`.
- Dinding tak terlihat di tepi pulau: collider biasa, tidak memengaruhi render.

## Dampak

- **Pengalaman:** terasa seperti crash. Pengunjung portofolio bisa mengira situsnya rusak dan pergi.
- **Performa:** setiap pergantian tier memicu kompilasi shader dan alokasi GPU, sehingga muncul macet tambahan selain kedipnya.
- **Kualitas grafis tidak stabil:** bayangan, refleksi dan post-processing hilang-muncul di depan mata pengguna.
- **Memori GPU:** pergantian berulang menambah kebocoran tekstur kecil. Di perangkat lemah, risiko context lost meningkat
  dan seluruh tampilan 3D berhenti.
- **Mobile:** HP mulai di tier `low` dan lebih sering berada di batas FPS, jadi kemungkinan paling sering kena.

## Testing (untuk membuktikan penyebab)

Jalankan `npm run dev`, buka `http://localhost:5173/?stats` (overlay FPS, draw call, jumlah geometri dan tekstur GPU).

- [ ] **T1, reproduksi:** Quality = Auto. Susuri tepi pulau satu putaran penuh, lewati kedua muara sungai (air terjun)
  dan keempat pojok. Catat FPS di tepi vs di tengah, dan kapan kedip terjadi.
- [ ] **T2, kunci kualitas:** Menu → Options → Quality = **Medium** (tetap, bukan Auto). Ulangi T1.
  Jika kedip hilang, **penyebab #1 terbukti**.
- [ ] **T3, per tier:** ulangi T1 dengan Quality = **High** lalu **Low**.
  Kedip seluruh layar hanya di Auto berarti penyebab #1. Bercak gelap lokal hanya di High berarti penyebab #3.
- [ ] **T4, context lost:** buka DevTools → Console selama T1. Cari `THREE.WebGLRenderer: Context Lost` atau
  layar *"The 3D view was interrupted"*. Jika muncul, berarti penyebab #2.
- [ ] **T5, log tier (sementara):** tambahkan `console.info('tier', TIERS[i])` di `stepTier` (`src/store.ts`).
  Setiap kedip harus bertepatan dengan satu baris log. Hapus log setelah selesai.
- [ ] **T6, memori:** di overlay `?stats`, catat jumlah geometri dan tekstur sebelum dan sesudah 3 putaran tepi.
  Angka yang terus naik berarti ada kebocoran.

## Rencana penyelesaian

Urutan dari yang paling murah. Dikerjakan setelah T2 membuktikan penyebab #1.

1. **Auto-quality hanya boleh turun, dan tidak reaktif terhadap penurunan sesaat.**
   Di `AutoQuality`, setelah turun satu kali, kunci tier (`setSettled(true)`), jangan naik lagi selama sesi.
   Perpanjang jendela ukur `PerformanceMonitor` (`ms`/`iterations`) agar penurunan FPS sesaat di tepi
   tidak langsung memicu turun tier. Perubahan kecil, hanya di satu komponen, dan menghilangkan siklus naik-turun.
2. **Pergantian tier tanpa membangun ulang yang mahal.** Jika masih terasa:
   - Biarkan `castShadow` tetap, matikan bayangan lewat `gl.shadowMap.enabled` atau tetapkan sekali saat start,
     supaya tidak ada kompilasi ulang semua material.
   - Pertahankan DPR saat auto turun dari Medium ke Low, atau ubah perlahan.
3. **Kalau penyebab #2 terbukti:** tutup kebocoran tekstur Low → Medium (kemungkinan dari drei `Environment`) dan
   pasang `EnvLighting` sekali saja, sembunyikan dengan `scene.environment = null` daripada unmount.
4. **Kalau penyebab #3 terbukti:** perkecil `aoRadius` atau `distanceFalloff` N8AO, atau matikan `halfRes`.

## Kriteria selesai

- [ ] Menyusuri seluruh tepi pulau, kedua muara sungai dan keempat pojok dengan Quality = Auto: tidak ada kedip hitam.
- [ ] Log tier menunjukkan paling banyak 1 kali turun tier per sesi, tidak pernah naik-turun berulang.
- [ ] Jumlah geometri dan tekstur di `?stats` stabil setelah 3 putaran.
- [ ] Tidak ada `Context Lost` di console.
- [ ] Diuji di desktop dan minimal satu HP asli.
