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
    if (location.origin !== classroom || !location.href.includes('videoList')) return;
    const table = document.querySelector('#listContainer_datatable');
    if (!table || document.querySelector('#art-replays')) return;
    const bar = document.createElement('div');
    bar.id = 'art-replays';
    bar.innerHTML =
        '<button>全选本页</button><button>选择全部页</button><button>清空</button><button>批量下载</button><button>暂停</button><button>取消</button><button>重试失败项</button><output aria-live="polite"></output>';
    const [page, all, clear, start, pause, cancel, retry] = bar.querySelectorAll('button');
    const info = bar.querySelector('output');
    const selected = new Map();
    const failures = [];
    const course =
        document.querySelector('#courseMenu_link,#courseName')?.textContent.trim() ||
        document.title.split('–').pop().trim() ||
        '课堂实录';
    let busy = false;
    let paused = false;
    let control;
    let resume;
    const rows = replayRows(document, location.href);
    table.before(bar);

    const master = document.createElement('input');
    master.type = 'checkbox';
    master.setAttribute('aria-label', '选择本页全部回放');
    const headerLabel = document.createElement('label');
    headerLabel.className = 'art-check';
    headerLabel.append(master);
    headerLabel.onclick = (event) => event.stopPropagation();
    table.querySelector('thead th')?.prepend(headerLabel);
    master.onchange = () => {
        for (const item of rows) {
            if (master.checked) selected.set(item.url, item);
            else selected.delete(item.url);
        }
        update();
    };
    function update() {
        const count = rows.filter((item) => selected.has(item.url)).length;
        master.checked = count > 0 && count === rows.length;
        master.indeterminate = count > 0 && count < rows.length;
        master.disabled = busy || !rows.length;
        for (const item of rows) {
            item.box.checked = selected.has(item.url);
            item.box.disabled = busy;
            item.direct.disabled = busy;
        }
        for (const btn of [page, all, clear, start, retry]) btn.disabled = busy;
        start.disabled = busy || !selected.size;
        start.textContent = '批量下载 (' + selected.size + ')';
        retry.hidden = !failures.length;
        pause.hidden = cancel.hidden = !busy;
        pause.textContent = paused ? '继续' : '暂停';
    }
    for (const item of rows) {
        const box = document.createElement('input');
        box.type = 'checkbox';
        box.className = 'art-pick';
        box.setAttribute('aria-label', '选择 ' + item.title);
        item.box = box;
        box.onclick = (event) => event.stopPropagation();
        box.onchange = () => {
            if (box.checked) selected.set(item.url, item);
            else selected.delete(item.url);
            update();
        };
        const label = document.createElement('label');
        label.className = 'art-check';
        label.append(box);
        item.row.cells[0].prepend(label);
        attachDownload(item, (entry) => run([entry]));
    }
    for (const btn of bar.querySelectorAll('button')) btn.type = 'button';
    page.onclick = () => {
        rows.forEach((item) => selected.set(item.url, item));
        update();
    };
    clear.onclick = () => {
        selected.clear();
        info.textContent = '';
        update();
    };
    all.onclick = async () => {
        rows.forEach((item) => selected.set(item.url, item));
        busy = true;
        control = new AbortController();
        update();
        pause.hidden = true;
        const visited = new Set([location.href]);
        let doc = document;
        let base = location.href;
        try {
            for (;;) {
                const links = doc.querySelectorAll(
                    '#listContainer a[href],.paging a[href],.pagingprefs a[href],a[href*="pageIndex"],a[href*="startIndex"]',
                );
                const urls = [...links]
                    .map((a) => a.getAttribute('href'))
                    .filter((h) => h && !/^(#|javascript:)/i.test(h))
                    .map((h) => new URL(h, base))
                    .filter(
                        (u) =>
                            u.origin === classroom &&
                            u.pathname === location.pathname &&
                            /(?:pageIndex|startIndex|pageNumber|[?&]page=|listContainer_page)/i.test(u.search) &&
                            u.searchParams.get('course_id') === new URL(location.href).searchParams.get('course_id'),
                    );
                const next = urls.find((u) => !visited.has(u.href));
                if (!next) {
                    if (!urls.length && visited.size === 1) info.textContent = '已选本页，未识别到其他分页链接';
                    else info.textContent = '已读取 ' + visited.size + ' 页';
                    break;
                }
                if (visited.size >= 100) throw Error('达到 100 页读取上限');
                base = next.href;
                visited.add(base);
                info.textContent = '正在读取第 ' + visited.size + ' 页';
                const response = await fetch(base, { signal: control.signal });
                if (!response.ok || new URL(response.url || base).origin !== classroom) throw Error('分页请求失败');
                doc = new DOMParser().parseFromString(await response.text(), 'text/html');
                const entries = replayRows(doc, base);
                if (!entries.length) throw Error('未识别到下一页回放');
                for (const item of entries)
                    if (!selected.has(item.url)) selected.set(item.url, { title: item.title, url: item.url });
            }
        } catch (err) {
            info.textContent = control.signal.aborted ? '已停止读取' : '分页读取失败，请检查网络及登录状态';
        } finally {
            busy = false;
            update();
        }
    };
    pause.onclick = () => {
        paused = !paused;
        if (!paused) resume?.();
        update();
        if (paused) pause.textContent = '继续（当前项完成后暂停）';
    };
    cancel.onclick = () => {
        control.abort();
        resume?.();
    };
    async function run(items) {
        busy = true;
        control = new AbortController();
        failures.length = 0;
        update();
        let done = 0;
        const used = new Map();
        for (const item of items.sort((a, b) => a.title.localeCompare(b.title, 'zh', { numeric: true }))) {
            if (paused && !control.signal.aborted)
                await new Promise((resolve) => {
                    resume = resolve;
                });
            if (control.signal.aborted) break;
            const title = course + '_' + item.title;
            const number = (used.get(title) || 0) + 1;
            used.set(title, number);
            item.name = number === 1 ? title : title + '_' + number;
            const status = (stage) => {
                info.textContent = done + failures.length + 1 + '/' + items.length + ' · ' + item.title + ' · ' + stage;
            };
            status('加载中');
            try {
                item.display?.('加载中');
                await runReplay(item, control.signal, (stage) => {
                    status(stage);
                    item.display?.(stage);
                });
                item.display?.('已提交');
                done++;
                selected.delete(item.url);
            } catch (err) {
                item.display?.(control.signal.aborted ? '已取消' : '失败');
                if (control.signal.aborted) break;
                failures.push(item);
                item.error = '请检查网络及播放权限';
            }
            update();
        }
        busy = paused = false;
        info.textContent =
            (control.signal.aborted ? '已取消，' : '') +
            '已提交 ' +
            done +
            ' 项，失败 ' +
            failures.length +
            (failures.length ? ' · ' + failures[0].title + ' ' + failures[0].error : '');
        update();
    }
    start.onclick = () => run([...selected.values()]);
    retry.onclick = () => run([...failures]);
    if (!rows.length) info.textContent = '未识别到可用的回放链接';
    update();
}
