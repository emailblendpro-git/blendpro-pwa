// Algoritmos do Roteirizador: divisão em dias (agrupamento geográfico
// equilibrado) e ordem de visita (vizinho mais próximo + 2-opt).
// Distâncias em linha reta (Haversine) × fator de estrada (estimativa).

export const FATOR_ESTRADA = 1.35;

export function haversine(a, b) {
    const R = 6371;
    const rad = (x) => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

// PRNG determinístico para o mesmo conjunto de máquinas gerar sempre a mesma rota.
function mulberry32(seed) {
    let t = seed;
    return () => {
        t += 0x6d2b79f5;
        let r = Math.imul(t ^ (t >>> 15), 1 | t);
        r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
        return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
}

function centroide(pts) {
    return {
        lat: pts.reduce((s, p) => s + p.lat, 0) / pts.length,
        lng: pts.reduce((s, p) => s + p.lng, 0) / pts.length,
    };
}

// Comprimento do trajeto (km, estimado por estrada). Com base: base → paradas → base.
export function distanciaRota(ordem, base) {
    if (ordem.length === 0) return 0;
    let total = 0;
    for (let i = 1; i < ordem.length; i++) total += haversine(ordem[i - 1], ordem[i]);
    if (base) total += haversine(base, ordem[0]) + haversine(ordem[ordem.length - 1], base);
    return total * FATOR_ESTRADA;
}

// Vizinho mais próximo + 2-opt. Com base, o trajeto é fechado (sai e volta à base);
// sem base, é um caminho aberto começando pelo ponto mais afastado do centro.
export function ordenarParadas(paradas, base, otimizar = true) {
    if (paradas.length <= 2) return [...paradas];

    const restantes = [...paradas];
    let atual;
    if (base) {
        atual = base;
    } else {
        const c = centroide(paradas);
        restantes.sort((a, b) => haversine(c, b) - haversine(c, a));
        atual = restantes.shift();
    }
    const ordem = base ? [] : [atual];
    while (restantes.length) {
        let melhor = 0;
        let melhorD = Infinity;
        for (let i = 0; i < restantes.length; i++) {
            const d = haversine(atual, restantes[i]);
            if (d < melhorD) { melhorD = d; melhor = i; }
        }
        atual = restantes.splice(melhor, 1)[0];
        ordem.push(atual);
    }

    if (!otimizar) return ordem;

    // 2-opt
    const custo = (o) => distanciaRota(o, base);
    let melhorou = true;
    let iter = 0;
    while (melhorou && iter++ < 50) {
        melhorou = false;
        for (let i = 0; i < ordem.length - 1; i++) {
            for (let j = i + 1; j < ordem.length; j++) {
                const nova = [...ordem.slice(0, i), ...ordem.slice(i, j + 1).reverse(), ...ordem.slice(j + 1)];
                if (custo(nova) < custo(ordem) - 1e-9) {
                    ordem.splice(0, ordem.length, ...nova);
                    melhorou = true;
                }
            }
        }
    }
    return ordem;
}


// Dispersão do dia: soma das distâncias das paradas ao centro do grupo (km).
// Penaliza dias com paradas espalhadas em regiões distantes.
function dispersao(g) {
    if (g.length < 2) return 0;
    const c = centroide(g);
    return g.reduce((s, p) => s + haversine(p, c), 0);
}

// Divisão em faixas contíguas: ordena as paradas por um critério (eixo principal
// ou ângulo ao redor da base) e escolhe os melhores pontos de corte.
function fatiar(ordenadas, k, minS, maxS, base) {
    const n = ordenadas.length;
    const custo = (ini, fim) => distanciaRota(ordenarParadas(ordenadas.slice(ini, fim), base, false), base);
    const memo = new Map();
    const c = (ini, fim) => {
        const key = ini * 1000 + fim;
        if (!memo.has(key)) memo.set(key, custo(ini, fim));
        return memo.get(key);
    };
    let melhor = null;
    let melhorScore = Infinity;
    const cortes = [];
    const rec = (ini, restante) => {
        if (restante === 1) {
            const tam = n - ini;
            if (tam < minS || tam > maxS) return;
            const partes = [...cortes, n];
            let a = 0;
            const kms = partes.map((f) => { const v = c(a, f); a = f; return v; });
            const score = kms.reduce((x, y) => x + y, 0) + Math.max(...kms)
                + 2 * partes.reduce((sum, f, i) => sum + dispersao(ordenadas.slice(i ? partes[i - 1] : 0, f)), 0);
            if (score < melhorScore) { melhorScore = score; melhor = partes; }
            return;
        }
        for (let fim = ini + minS; fim <= Math.min(ini + maxS, n - minS * (restante - 1)); fim++) {
            cortes.push(fim);
            rec(fim, restante - 1);
            cortes.pop();
        }
    };
    rec(0, k);
    if (!melhor) return null;
    let a = 0;
    const grupos = melhor.map((f) => { const g = ordenadas.slice(a, f); a = f; return g; });
    return { grupos, score: melhorScore };
}

function candidatosPorFaixas(paradas, k, tolerancia, base) {
    const n = paradas.length;
    const media = n / k;
    const tol = Math.min(Number.isFinite(tolerancia) ? tolerancia : 0.6, 0.6);
    const minS = Math.max(1, Math.floor(media * (1 - tol)));
    const maxS = Math.ceil(media * (1 + tol));
    const cen = centroide(paradas);
    const lista = [];

    // Eixo principal (PCA 2D) — bom para regiões alongadas (norte × sul)
    const xs = paradas.map((p) => ({ p, x: (p.lng - cen.lng) * Math.cos((cen.lat * Math.PI) / 180), y: p.lat - cen.lat }));
    const sxx = xs.reduce((s, q) => s + q.x * q.x, 0);
    const syy = xs.reduce((s, q) => s + q.y * q.y, 0);
    const sxy = xs.reduce((s, q) => s + q.x * q.y, 0);
    const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);
    const eixo = [...xs].sort((a, b) => (a.x * Math.cos(ang) + a.y * Math.sin(ang)) - (b.x * Math.cos(ang) + b.y * Math.sin(ang))).map((q) => q.p);
    lista.push(fatiar(eixo, k, minS, maxS, base));

    // Leque (ângulo ao redor da base ou do centro), começando no maior vazio angular
    const ref = base || cen;
    const comAng = paradas.map((p) => ({ p, a: Math.atan2(p.lat - ref.lat, p.lng - ref.lng) })).sort((u, v) => u.a - v.a);
    let ini = 0;
    let maiorGap = -1;
    comAng.forEach((q, i) => {
        const prox = comAng[(i + 1) % n];
        const gap = (prox.a - q.a + 2 * Math.PI) % (2 * Math.PI);
        if (gap > maiorGap) { maiorGap = gap; ini = (i + 1) % n; }
    });
    const leque = comAng.map((_, i) => comAng[(ini + i) % n].p);
    lista.push(fatiar(leque, k, minS, maxS, base));

    return lista.filter(Boolean);
}

// Divide as paradas em `k` grupos geograficamente compactos e com quantidade equilibrada.
// tolerancia: 0 = mesma quantidade em todos os dias; 0.3 = até 30% de diferença;
// Infinity = sem equilíbrio (dias por região geográfica pura).
export function dividirEmDias(paradas, k, base, tolerancia = 0) {
    if (k <= 1 || paradas.length <= k) {
        if (paradas.length <= k) return paradas.map((p) => [p]).concat(Array.from({ length: Math.max(0, k - paradas.length) }, () => []));
        return [paradas];
    }

    const rand = mulberry32(paradas.length * 7919 + k);
    let melhorGrupos = null;
    let melhorScore = Infinity;

    for (let tentativa = 0; tentativa < 30; tentativa++) {
        // k-means++ para escolher centros iniciais
        const centros = [paradas[Math.floor(rand() * paradas.length)]];
        while (centros.length < k) {
            const d2 = paradas.map((p) => Math.min(...centros.map((c) => haversine(p, c))) ** 2);
            const soma = d2.reduce((s, x) => s + x, 0);
            let alvo = rand() * soma;
            let idx = 0;
            for (; idx < d2.length - 1; idx++) { alvo -= d2[idx]; if (alvo <= 0) break; }
            centros.push(paradas[idx]);
        }

        let grupos = [];
        for (let it = 0; it < 25; it++) {
            grupos = Array.from({ length: k }, () => []);
            paradas.forEach((p) => {
                let g = 0;
                let gd = Infinity;
                centros.forEach((c, i) => { const d = haversine(p, c); if (d < gd) { gd = d; g = i; } });
                grupos[g].push(p);
            });
            grupos.forEach((g, i) => { if (g.length) centros[i] = centroide(g); });
        }

        // Equilibra a quantidade: move a parada mais próxima do grupo menor
        const media = paradas.length / k;
        const alvoMax = Number.isFinite(tolerancia) ? Math.ceil(media * (1 + tolerancia)) : paradas.length;
        const alvoMin = Number.isFinite(tolerancia) ? Math.floor(media * (1 - tolerancia)) : 0;
        let seguranca = 500;
        while (seguranca-- > 0) {
            const maior = grupos.reduce((a, g, i) => (g.length > grupos[a].length ? i : a), 0);
            const menor = grupos.reduce((a, g, i) => (g.length < grupos[a].length ? i : a), 0);
            if (grupos[maior].length <= alvoMax && grupos[menor].length >= alvoMin) break;
            const c = centroide(grupos[menor].length ? grupos[menor] : [grupos[maior][0]]);
            let idx = 0;
            let idD = Infinity;
            grupos[maior].forEach((p, i) => { const d = haversine(p, c); if (d < idD) { idD = d; idx = i; } });
            grupos[menor].push(grupos[maior].splice(idx, 1)[0]);
        }

        const kms = grupos.map((g) => distanciaRota(ordenarParadas(g, base), base));
        // total de km + peso no pior dia (evita um dia gigante e os outros vazios)
        const score = kms.reduce((s, x) => s + x, 0) + Math.max(...kms);
        if (score < melhorScore) { melhorScore = score; melhorGrupos = grupos.map((g) => [...g]); }
    }

    // Compara com as divisões por faixas geográficas e fica com a de menor custo
    const scoreDe = (grupos) => {
        const kms = grupos.map((g) => distanciaRota(ordenarParadas(g, base, false), base));
        return kms.reduce((x, y) => x + y, 0) + Math.max(...kms) + 2 * grupos.reduce((sum, g) => sum + dispersao(g), 0);
    };
    let melhorFinal = melhorGrupos;
    let melhorFinalScore = scoreDe(melhorGrupos);
    for (const cand of candidatosPorFaixas(paradas, k, tolerancia, base)) {
        const sc = scoreDe(cand.grupos);
        if (sc < melhorFinalScore) { melhorFinalScore = sc; melhorFinal = cand.grupos; }
    }
    melhorGrupos = melhorFinal;

    // Ordena os dias do mais ao norte ao mais ao sul (rótulos estáveis)
    return melhorGrupos.sort((a, b) => (b.length ? centroide(b).lat : -90) - (a.length ? centroide(a).lat : -90));
}

// Link do Google Maps com paradas intermediárias (limite ~9 por link).
export function linksGoogleMaps(ordem, base, maxParadas = 9) {
    const pt = (p) => `${p.lat},${p.lng}`;
    const links = [];
    for (let i = 0; i < ordem.length; i += maxParadas) {
        const trecho = ordem.slice(i, i + maxParadas);
        const ehUltimo = i + maxParadas >= ordem.length;
        const origem = i === 0 ? (base || trecho[0]) : ordem[i - 1];
        let destino;
        let intermediarias;
        if (ehUltimo && base) { destino = base; intermediarias = trecho; }
        else { destino = trecho[trecho.length - 1]; intermediarias = trecho.slice(0, -1); }
        const params = new URLSearchParams({ api: '1', origin: pt(origem), destination: pt(destino), travelmode: 'driving' });
        if (intermediarias.length) params.set('waypoints', intermediarias.map(pt).join('|'));
        links.push(`https://www.google.com/maps/dir/?${params.toString()}`);
    }
    return links;
}
