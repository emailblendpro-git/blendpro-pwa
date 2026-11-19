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
export function ordenarParadas(paradas, base) {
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

// Divide as paradas em `k` grupos geograficamente compactos e com quantidade equilibrada.
export function dividirEmDias(paradas, k, base) {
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
        const alvoMax = Math.ceil(paradas.length / k);
        const alvoMin = Math.floor(paradas.length / k);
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

        const score = grupos.reduce((s, g) => s + distanciaRota(ordenarParadas(g, base), base), 0);
        if (score < melhorScore) { melhorScore = score; melhorGrupos = grupos.map((g) => [...g]); }
    }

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
