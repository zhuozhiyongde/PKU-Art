const classroom = 'https://course.pku.edu.cn';
const studio = 'https://onlineroomse.pku.edu.cn';

export function listenForReplay(source, downloadHlsVideo, sanitizeFileName) {
    let active = false;
    window.addEventListener('message', async (event) => {
        const port = event.ports[0];
        if (active || !port || event.origin !== classroom || event.data?.type !== 'art-replay-start') return;
        if (event.source !== parent && event.source !== parent.parent) return;
        if (typeof event.data.title !== 'string') return;
        const info = source();
        if (!info.url || !info.name) return;
        active = true;
        const controller = new AbortController();
        let task;
        port.onmessage = () => {
            controller.abort();
            task?.abort?.();
        };
        port.postMessage({ stage: '正在下载' });
        const mute = () =>
            document.querySelectorAll('video,audio').forEach((el) => {
                el.muted = true;
                el.pause();
            });
        document.addEventListener('play', mute, true);
        mute();
        try {
            const name = sanitizeFileName(event.data.title || info.name) + (info.hls ? '.ts' : '.mp4');
            if (info.hls) {
                await downloadHlsVideo({
                    playlistUrl: info.url,
                    fileName: name,
                    signal: controller.signal,
                    onProgress(p) {
                        port.postMessage({
                            stage: p.totalSegments
                                ? Math.floor((p.completedSegments * 100) / p.totalSegments) + '%'
                                : p.stage,
                        });
                    },
                });
            } else {
                await new Promise((resolve, reject) => {
                    task = GM_download({
                        url: info.url,
                        name,
                        onload: resolve,
                        onerror: reject,
                        ontimeout: reject,
                        onprogress: (p) =>
                            port.postMessage({
                                stage: p.total ? Math.floor((100 * p.loaded) / p.total) + '%' : '下载中',
                            }),
                    });
                });
            }
            port.postMessage({ done: true, hold: info.hls });
        } catch (err) {
            port.postMessage({ error: '下载失败，请检查网络和下载权限' });
        } finally {
            port.close();
        }
    });
}

function runReplay(item, signal, status) {
    return new Promise((resolve, reject) => {
        const frame = document.createElement('iframe');
        frame.style.cssText = 'position:fixed;left:-5000px;width:960px;height:540px;pointer-events:none';
        frame.tabIndex = -1;
        frame.setAttribute('aria-hidden', 'true');
        frame.allow = "autoplay 'none'";
        frame.src = item.url;
        let channel;
        let finished = false;
        const abort = () => finish('取消');
        let timeout = setTimeout(() => finish('未检测到播放器，请检查登录或播放权限'), 60000);
        function finish(error, hold) {
            if (finished) return;
            finished = true;
            clearInterval(poll);
            clearTimeout(timeout);
            signal.removeEventListener('abort', abort);
            if (error) channel?.postMessage('abort');
            channel?.close();
            // Keep the source blob alive while the browser copies the TS file.
            setTimeout(() => frame.remove(), hold ? 305000 : error ? 1200 : 0);
            if (error) reject(Error(error));
            else resolve();
        }
        function probe(target) {
            const { port1, port2 } = new MessageChannel();
            port1.onmessage = ({ data }) => {
                if (finished || (channel && channel !== port1)) return;
                channel = port1;
                clearInterval(poll);
                clearTimeout(timeout);
                if (data.done || data.error) return finish(data.error, data.hold);
                status(data.stage);
                timeout = setTimeout(() => finish('下载长时间无进度'), 300000);
            };
            target.postMessage({ type: 'art-replay-start', title: item.name }, studio, [port2]);
            setTimeout(() => {
                if (port1 !== channel) port1.close();
            }, 10000);
        }
        const poll = setInterval(() => {
            const win = frame.contentWindow;
            if (!win) return;
            if (new URL(item.url).origin === studio) probe(win);
            else {
                try {
                    for (const child of win.document.querySelectorAll('iframe')) {
                        // The CAS redirect keeps the original iframe src after navigation.
                        if (
                            (child.src.startsWith(studio + '/player') ||
                                child.src.startsWith('https://yjapise.pku.edu.cn/casapi/')) &&
                            child.contentWindow
                        ) {
                            probe(child.contentWindow);
                            break;
                        }
                    }
                } catch {
                    probe(win);
                }
            }
        }, 750);
        if (signal.aborted) return abort();
        signal.addEventListener('abort', abort, { once: true });
        document.body.append(frame);
    });
}

function replayRows(doc, base) {
    const items = [];
    for (const row of doc.querySelectorAll('#listContainer_databody > tr')) {
        const link = [...row.querySelectorAll('a,button,[onclick]')].find(
            (el) => /playVideo|onlineroomse/.test(el.outerHTML) || /观看|回放|播放/.test(el.textContent),
        );
        if (!link) continue;
        const href = link.getAttribute('href') || '';
        const raw =
            href && !/^(javascript:|#)/i.test(href)
                ? href
                : (href + ' ' + link.getAttribute('onclick')).match(
                      /['"]([^'"]*(?:playVideo|onlineroomse)[^'"]*)['"]/,
                  )?.[1];
        if (!raw) continue;
        let url;
        try {
            url = new URL(raw, base);
        } catch {
            continue;
        }
        if (url.origin === classroom && !url.pathname.endsWith('/playVideo.action')) continue;
        if (url.origin !== classroom && !(url.origin === studio && url.pathname === '/player')) continue;
        const title = row.cells[0]?.textContent.trim() || row.cells[1]?.textContent.trim() || '课堂实录';
        items.push({ url: url.href, title, row });
    }
    return items;
}

function attachDownload(item, onClick) {
    const cell = item.row.cells[item.row.cells.length - 1];
    const direct = document.createElement('button');
    direct.type = 'button';
    direct.className = 'art-direct';
    direct.textContent = '下载';
    direct.onclick = (event) => {
        event.stopPropagation();
        onClick(item);
    };
    const meter = document.createElement('progress');
    meter.max = 100;
    meter.className = 'art-meter';
    meter.hidden = true;
    const note = document.createElement('span');
    note.className = 'art-status';
    note.setAttribute('role', 'status');
    meter.setAttribute('aria-label', '下载进度');
    cell.append(direct, meter, note);
    item.direct = direct;
    item.display = (stage) => {
        note.textContent = stage;
        meter.hidden = false;
        if (stage.endsWith('%')) meter.value = parseInt(stage, 10);
        else if (stage === '已提交') meter.value = 100;
        else if (stage === '已取消' || stage === '失败') meter.value = 0;
        else meter.removeAttribute('value');
    };
}

export function initializeReplayList() {
    if (location.origin !== classroom || !location.pathname.endsWith('/videoList.action')) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupQueue, { once: true });
    else setupQueue();
}
function setupQueue() {
    const table = document.querySelector('#listContainer_datatable');
    if (!table || table.querySelector('.art-direct')) return;
    const rows = replayRows(document, location.href);
    const course = document.querySelector('#courseMenu_link,#courseName')?.textContent.trim() || document.title;
    for (const item of rows) attachDownload(item, download);
    let active;
    async function download(item) {
        if (active) {
            if (active.item === item) active.controller.abort();
            return;
        }
        const controller = new AbortController();
        active = { item, controller };
        for (const entry of rows) entry.direct.disabled = entry !== item;
        item.direct.textContent = '取消';
        item.name = course + '_' + item.title;
        item.display('加载中');
        try {
            await runReplay(item, controller.signal, item.display);
            item.display('已提交');
        } catch {
            item.display(controller.signal.aborted ? '已取消' : '失败');
        } finally {
            active = null;
            item.direct.textContent = '下载';
            for (const entry of rows) entry.direct.disabled = false;
        }
    }
}
