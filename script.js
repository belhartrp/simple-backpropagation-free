
    // Pembulatan numerik yang memengaruhi hasil komputasi
    function roundN(v, d) {
      const f = Math.pow(10, d);
      return Math.round((v + Number.EPSILON) * f) / f;
    } // Stabilkan pembulatan dengan Number.EPSILON dan gunakan di setiap langkah hasil [web:24][web:25]

    // Format angka/persen menggunakan locale id (koma desimal)
    function makeNumberString(v, d) {
      const nf = new Intl.NumberFormat('id', { minimumFractionDigits: d, maximumFractionDigits: d });
      return nf.format(v);
    } // Intl.NumberFormat untuk kontrol jumlah digit fraksional [web:40]
    function percentString(v, d) {
      return `${makeNumberString(v, d)}%`;
    } // Persentase untuk log [web:40]

    // State
    let S = {
      alpha: 0, b0: 0, t: 0, ethPct: 0, decimals: 2, maxIter: 10,
      Xinit: [], Winit: [],
      Wtrain: [], bTrain: 0,
      n: 0, e: 0, ep: 0, count: 1, converged: false
    };

    const pairWrap = document.getElementById('pairs');
    const logEl = document.getElementById('log');
    const statusEl = document.getElementById('status');

    function appendLog(line) { logEl.textContent += line + "\n"; logEl.scrollTop = logEl.scrollHeight; } // Tambah baris log saat berjalan [web:32]
    function garis() { appendLog("===================================="); } // Separator sesuai contoh [web:32]

    // Input dinamis pasangan x-w
    let pairRows = [];
    function addPair(xVal = 0, wVal = 0) {
      const row = document.createElement('div');
      row.className = 'pair';
      const x = document.createElement('input');
      x.type = 'number'; x.step = 'any'; x.value = xVal;
      const w = document.createElement('input');
      w.type = 'number'; w.step = 'any'; w.value = wVal;
      const del = document.createElement('button');
      del.textContent = 'Remove'; del.className = 'danger';

      x.addEventListener('input', scheduleRestart);
      w.addEventListener('input', scheduleRestart);
      del.addEventListener('click', () => {
        pairWrap.removeChild(row);
        pairRows = pairRows.filter(p => p.row !== row);
        scheduleRestart();
      });

      row.appendChild(x); row.appendChild(w); row.appendChild(del);
      pairWrap.appendChild(row);
      pairRows.push({ row, x, w });
      scheduleRestart();
    } // Input diubah user akan memicu restart dari inisiasi baru [web:33]

    function clearPairs() { pairWrap.innerHTML = ''; pairRows = []; scheduleRestart(); } // Bersihkan daftar dan restart [web:33]

    // Baca parameter kontrol
    function readTop() {
      S.alpha = parseFloat(document.getElementById('alpha').value) || 0;
      S.b0 = parseFloat(document.getElementById('b').value) || 0;
      S.t = parseFloat(document.getElementById('t').value) || 0;
      S.ethPct = parseFloat(document.getElementById('ethPct').value) || 0;
      S.decimals = Math.max(0, parseInt(document.getElementById('decimals').value || '2', 10));
      S.maxIter = Math.max(1, parseInt(document.getElementById('maxIter').value || '10', 10));
    } // oninput memicu perhitungan ulang langsung [web:64]

    // Snapshot inisiasi dari UI (x, w) -> dipakai sepanjang training
    function snapshotInitFromUI() {
      S.Xinit = pairRows.map(p => parseFloat(p.x.value) || 0);
      S.Winit = pairRows.map(p => parseFloat(p.w.value) || 0);
      S.Wtrain = [...S.Winit]; // salinan internal yang akan diupdate [web:97]
      S.bTrain = S.b0;
    } // UI tidak akan diubah oleh sistem; hanya state internal yang berubah [web:97][web:95]

    function calcN(X, W, b) {
      let sum = 0;
      for (let i = 0; i < X.length; i++) sum += W[i] * X[i];
      return sum + b;
    } // Σ(wi·xi)+b dipakai untuk komputasi setiap iterasi [web:33]

    function calcE(t, n) {
      if (t === 0) return 0; // Hindari pembagian 0 jika default t=0
      return Math.abs((t - n)) / t;
    } // e = |t - n| / t dengan perlindungan t=0 [web:33]

    // Cetak Iterasi 1: tampilkan “jalannya”
    function printIter1Verbose() {
      const d = S.decimals;
      appendLog(`Iterasi 1`);
      let line1 = `n = `;
      for (let i = 0; i < S.Winit.length; i++) {
        line1 += `${makeNumberString(S.Winit[i], d)} * ${makeNumberString(S.Xinit[i], d)}`;
        if (i < S.Winit.length - 1) line1 += " + ";
      }
      line1 += ` + ${makeNumberString(S.b0, d)}`;
      appendLog(line1);

      let line2 = `n = `;
      for (let i = 0; i < S.Winit.length; i++) {
        const term = roundN(S.Winit[i] * S.Xinit[i], d);
        line2 += `${makeNumberString(term, d)}`;
        if (i < S.Winit.length - 1) line2 += " + ";
      }
      line2 += ` + ${makeNumberString(S.b0, d)}`;
      appendLog(line2);

      appendLog(`n = ${makeNumberString(S.n, d)}`);
      appendLog(``);
      appendLog(`e = (${makeNumberString(S.t, d)} - ${makeNumberString(S.n, d)})/${makeNumberString(S.t, d)}`);
      appendLog(`e = ${percentString(S.ep, d)}`);
      garis();
    } // Format langkah detail untuk iterasi awal sesuai contoh yang diinginkan [web:33]

    function stepOnceVerbose() {
      const d = S.decimals;
      const nBefore = S.n;
      const eBefore = S.e;

      appendLog(`Iterasi ${S.count + 1}`);

      // Update w_i (tuliskan jalannya)
      for (let i = 0; i < S.Wtrain.length; i++) {
        const wOld = S.Wtrain[i];
        const delta = roundN(S.alpha * eBefore * S.Xinit[i], d);
        const wNew = roundN(nBefore > S.t ? (wOld - delta) : (wOld + delta), d);
        const sign = (nBefore > S.t) ? "-" : "+";
        appendLog(`w${i+1} = ${makeNumberString(wOld, d)} ${sign} ${makeNumberString(S.alpha, d)} * ${makeNumberString(eBefore, d)} * ${makeNumberString(S.Xinit[i], d)}`);
        appendLog(`w${i+1} = ${makeNumberString(wOld, d)} ${sign} ${makeNumberString(delta, d)}`);
        appendLog(`w${i+1} = ${makeNumberString(wNew, d)}`);
        appendLog(``);
        S.Wtrain[i] = wNew;
      }

      // Update b (tuliskan jalannya)
      const bOld = S.bTrain;
      const bDelta = roundN(eBefore * S.t, d);
      const bNew = roundN(nBefore > S.t ? (bOld - bDelta) : (bOld + bDelta), d);
      const bSign = (nBefore > S.t) ? "-" : "+";
      appendLog(`b = ${makeNumberString(bOld, d)} ${bSign} ${makeNumberString(eBefore, d)} * ${makeNumberString(S.t, d)}`);
      appendLog(`b = ${makeNumberString(bOld, d)} ${bSign} ${makeNumberString(bDelta, d)}`);
      appendLog(`b = ${makeNumberString(bNew, d)}`);
      appendLog(``);
      S.bTrain = bNew;

      // Hitung n (jalannya)
      let line1 = `n = `;
      for (let i = 0; i < S.Wtrain.length; i++) {
        line1 += `${makeNumberString(S.Wtrain[i], d)} * ${makeNumberString(S.Xinit[i], d)}`;
        if (i < S.Wtrain.length - 1) line1 += " + ";
      }
      line1 += ` + ${makeNumberString(S.bTrain, d)}`;
      appendLog(line1);

      let line2 = `n = `;
      for (let i = 0; i < S.Wtrain.length; i++) {
        const term = roundN(S.Wtrain[i] * S.Xinit[i], d);
        line2 += `${makeNumberString(term, d)}`;
        if (i < S.Wtrain.length - 1) line2 += " + ";
      }
      line2 += ` + ${makeNumberString(S.bTrain, d)}`;
      appendLog(line2);

      S.n = roundN(calcN(S.Xinit, S.Wtrain, S.bTrain), d);
      appendLog(`n = ${makeNumberString(S.n, d)}`);
      appendLog(``);

      // Hitung e (jalannya)
      S.e = roundN(calcE(S.t, S.n), d);
      S.ep = roundN(S.e * 100, d);
      appendLog(`e = (${makeNumberString(S.t, d)} - ${makeNumberString(S.n, d)})/${makeNumberString(S.t, d)}`);
      appendLog(`e = ${percentString(S.ep, d)}`);
      garis();

      S.count += 1;

      if (S.ep <= S.ethPct || S.count >= S.maxIter) {
        S.converged = true;
        statusEl.textContent = 'status: converged';
      }
    } // Penjabaran langkah pembaruan w, b, n, e per iterasi mengikuti format yang diminta [web:33]

    function loopIfNeeded() {
      if (S.converged) return;
      if (S.ep > S.ethPct && S.count < S.maxIter) {
        stepOnceVerbose();
        requestAnimationFrame(loopIfNeeded);
      } else {
        S.converged = true;
        statusEl.textContent = 'status: converged';
      }
    } // rAF menjaga UI responsif saat iterasi otomatis real-time [web:41]

    // Restart training saat input berubah
    let rafId = null;
    function scheduleRestart() {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        readTop();
        snapshotInitFromUI();
        const d = S.decimals;
        S.Wtrain = S.Winit.slice();
        S.bTrain = S.b0;
        S.n = roundN(calcN(S.Xinit, S.Wtrain, S.bTrain), d);
        S.e = roundN(calcE(S.t, S.n), d);
        S.ep = roundN(S.e * 100, d);
        S.count = 1;
        S.converged = false;
        logEl.textContent = '';
        printIter1Verbose();
        statusEl.textContent = 'status: live';
        if (S.ep > S.ethPct) requestAnimationFrame(loopIfNeeded);
        else { S.converged = true; statusEl.textContent = 'status: converged'; }
      });
    } // oninput -> restart otomatis, tanpa tombol [web:33][web:41]

    // Event kontrol atas
    ['alpha','b','t','ethPct','decimals','maxIter'].forEach(id => {
      document.getElementById(id).addEventListener('input', scheduleRestart);
    }); // Reaktif terhadap perubahan nilai kontrol [web:64]

    // Tambah dua pair default (nilai 0)
    document.getElementById('addPair').addEventListener('click', () => { addPair(0, 0); });
    document.getElementById('clearPairs').addEventListener('click', () => { clearPairs(); });

    // Bootstrap: dua pair awal bernilai 0
    addPair(0, 0);
    addPair(0, 0);
    scheduleRestart();