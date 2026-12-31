export default function initializeCourseVideoSeek() {
    if (location.hostname !== 'onlineroomse.pku.edu.cn' || location.pathname !== '/player') return;
    // The player may use screen.width instead of the rendered track width when zoomed.

    let drag = null;
    const selector = '.cmc-main:fullscreen .cmc-progress';
    function paint(video) {
        const bar = video.closest('.cmc-main:fullscreen')?.querySelector('.cmc-progress');
        if (!bar || drag || !Number.isFinite(video.duration) || !(video.duration > 0)) return;
        bar.style.setProperty('--art-position', (100 * video.currentTime) / video.duration + '%');
    }
    for (const type of ['timeupdate', 'seeked', 'durationchange']) {
        document.addEventListener(
            type,
            (event) => {
                if (event.target.tagName === 'VIDEO') paint(event.target);
            },
            true,
        );
    }
    document.addEventListener('fullscreenchange', () => {
        drag = null;
        document.querySelectorAll('.cmc-main:fullscreen video').forEach(paint);
    });
    function handle(event) {
        const bar = drag || event.target.closest?.(selector);
        if (!bar || event.isPrimary === false || event.button > 0 || (event.type === 'click' && event.detail === 0))
            return;
        const video = bar.closest('.cmc-main')?.querySelector('video');
        if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
        const rect = bar.getBoundingClientRect();
        if (!rect.width) return;
        const fraction = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        const seconds = video.duration * fraction;
        if (event.type === 'pointermove' && !drag) {
            const time = new Date(seconds * 1000).toISOString().slice(11, 19);
            const tooltip = bar.querySelector('.progress-time');
            if (tooltip) {
                tooltip.textContent = time;
                tooltip.style.left =
                    Math.max(
                        0,
                        Math.min(rect.width - tooltip.offsetWidth, fraction * rect.width - tooltip.offsetWidth / 2),
                    ) + 'px';
            }
            bar.title = time;
            return;
        }
        event.stopImmediatePropagation();
        event.preventDefault();
        if (event.type === 'pointerdown') {
            drag = bar;
            bar.setPointerCapture(event.pointerId);
        }
        if (event.type === 'pointerup' && drag) {
            drag = null;
            video.currentTime = seconds;
            paint(video);
        } else if (drag) bar.style.setProperty('--art-position', 100 * fraction + '%');
    }
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mouseup', 'click']) {
        window.addEventListener(type, handle, true);
    }
    window.addEventListener(
        'pointercancel',
        () => {
            const video = drag?.closest('.cmc-main')?.querySelector('video');
            drag = null;
            if (video) paint(video);
        },
        true,
    );
}
