const youtubeHosts = ['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'];

export function parseMediaUrl(input: string, kind: 'image' | 'video') {
  let url: URL;
  try { url = new URL(input.trim()); } catch { throw new Error('Paste the full link, including https://.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new Error('Use an HTTP or HTTPS media link without sign-in details.');
  }

  const short = url.hostname === 'youtu.be';
  let embed = '';
  if (short || youtubeHosts.includes(url.hostname)) {
    if (kind !== 'video') throw new Error('Choose Load video or YouTube for a YouTube link.');
    const parts = url.pathname.split('/').filter(Boolean);
    const id = short ? parts[0] : parts[0] === 'watch' ? url.searchParams.get('v')
      : ['embed', 'shorts', 'live'].includes(parts[0]) ? parts[1] : null;
    if (!id || !/^[\w-]{11}$/.test(id)) throw new Error('Use a link to one YouTube video.');
    const player = new URL('https://www.youtube-nocookie.com/embed/' + id);
    const time = url.searchParams.get('t') || url.searchParams.get('start') || '';
    const duration = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(time);
    const seconds = duration ? Number(duration[1] || 0) * 3600 + Number(duration[2] || 0) * 60 + Number(duration[3] || 0) : 0;
    if (seconds) player.searchParams.set('start', String(seconds));
    player.searchParams.set('playsinline', '1');
    embed = player.href;
  }
  return { url: url.href, embed };
}
