import {describe, expect, it} from 'vitest';
import {parseMediaUrl} from '../scene/mediaUrl';

describe('scene media links', () => {
  it('keeps direct media on its own server, including signed URLs', () => {
    const url = 'https://example.org/clip.webm?token=abc';
    expect(parseMediaUrl('  ' + url, 'video')).toEqual({url, embed:''});
  });
  it.each(['https://youtu.be/M7lc1UVf-VE','https://www.youtube.com/watch?v=M7lc1UVf-VE','https://m.youtube.com/shorts/M7lc1UVf-VE','https://www.youtube.com/live/M7lc1UVf-VE'])('opens the official player for %s', url => {
    expect(new URL(parseMediaUrl(url,'video').embed).pathname).toBe('/embed/M7lc1UVf-VE');
  });
  it('only embeds individual videos from recognized YouTube hosts', () => {
    expect(parseMediaUrl('https://youtube.com.example.org/watch?v=M7lc1UVf-VE','video').embed).toBe('');
    expect(()=>parseMediaUrl('https://youtube.com/playlist?list=abc','video')).toThrow();
    expect(()=>parseMediaUrl('javascript:alert(1)','video')).toThrow();
    expect(()=>parseMediaUrl('https://youtu.be/M7lc1UVf-VE','image')).toThrow();
  });
});
