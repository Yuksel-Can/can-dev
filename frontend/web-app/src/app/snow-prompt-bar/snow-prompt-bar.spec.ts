import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SnowPromptBar } from './snow-prompt-bar';

describe('SnowPromptBar', () => {
  let fixture: ComponentFixture<SnowPromptBar>;
  let sent: string[];

  const field = () => fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
  const button = () => fixture.nativeElement.querySelector('.send') as HTMLButtonElement;
  const press = (init: KeyboardEventInit) =>
    field().dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, ...init }),
    );

  async function write(text: string): Promise<void> {
    field().value = text;
    field().dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(async () => {
    // jsdom'da tuval yok; bileşen karsız da çalışabilmeli.
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    fixture = TestBed.createComponent(SnowPromptBar);
    sent = [];
    fixture.componentInstance.messageSent.subscribe((message) => sent.push(message));
    await fixture.whenStable();
  });

  afterEach(() => vi.restoreAllMocks());

  it('Enter mesajı gönderir ve alanı temizler', async () => {
    await write('  Mutlu yıllar  ');
    press({});
    await fixture.whenStable();

    expect(sent).toEqual(['Mutlu yıllar']);
    expect(field().value).toBe('');
  });

  it('Shift+Enter göndermez', async () => {
    await write('ilk satır');
    press({ shiftKey: true });
    expect(sent).toEqual([]);
  });

  it('boş mesajda gönder düğmesi kapalıdır', async () => {
    expect(button().disabled).toBe(true);
    await write('   ');
    expect(button().disabled).toBe(true);
    await write('selam');
    expect(button().disabled).toBe(false);
  });

  it('controls kapalıyken yalnızca prompt bar görünür', async () => {
    fixture.componentRef.setInput('controls', false);
    await fixture.whenStable();
    expect(fixture.nativeElement.querySelector('.controls')).toBeNull();
    expect(field()).toBeTruthy();
  });
});
