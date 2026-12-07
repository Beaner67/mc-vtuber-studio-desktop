import {expect,it} from 'vitest';
import {IdleBlink} from '../tracking/idleBlink';
it('starts only by request and cancels an active blink when webcam tracking takes over',()=>{
  const blink = new IdleBlink();
  expect(blink.closed(10000,false)).toBe(false);
  expect(blink.closed(10001,true)).toBe(false);
  expect(blink.closed(17000,true)).toBe(true);
  expect(blink.closed(17010,false)).toBe(false);
  expect(blink.closed(17012,true)).toBe(false);
});
