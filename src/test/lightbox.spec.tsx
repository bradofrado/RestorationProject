import userEvent from '@testing-library/user-event';
import { RenderDocument } from '~/utils/components/event-page/render-document';
import { type EssayDocumentBlock } from '~/utils/essay-document/schema';
import { render, screen, waitFor, within } from './util';

beforeAll(() => {
  // jsdom has neither, and the carousel needs both
  window.matchMedia ??= () =>
    ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    } as unknown as MediaQueryList);
  window.IntersectionObserver ??= class {
    observe() {
      return undefined;
    }
    unobserve() {
      return undefined;
    }
    disconnect() {
      return undefined;
    }
  } as unknown as typeof IntersectionObserver;
});

const url = (name: string) => `https://a.com/${name}.png`;
const image = {
  id: 'a',
  type: 'essayImage',
  props: { url: url('map'), alt: 'A map', height: 200 },
  children: [],
} satisfies EssayDocumentBlock;
const carousel = {
  id: 'b',
  type: 'carousel',
  props: {
    images: JSON.stringify([
      { url: url('one'), alt: 'One' },
      { url: url('two'), alt: '' },
    ]),
    height: 200,
  },
  children: [],
} satisfies EssayDocumentBlock;

const renderEssay = (...blocks: EssayDocumentBlock[]) =>
  render(
    <RenderDocument
      page={{ title: 'Essay', description: '' }}
      blocks={blocks}
      categories={[]}
    />
  );
const open = async (name: string) => {
  await userEvent.click(screen.getByRole('button', { name }));
  return within(await screen.findByRole('dialog', { name: 'Image viewer' }));
};
const expectClosed = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

describe('The lightbox of an essay', () => {
  it('opens an image without buttons to other images', async () => {
    renderEssay(image);
    expect(screen.queryByRole('dialog')).toBeNull();

    const lightbox = await open('View full screen: A map');
    expect(lightbox.getByRole('img', { name: 'A map' })).toHaveAttribute(
      'src',
      url('map')
    );
    expect(lightbox.getAllByRole('button')).toHaveLength(1);
  });

  it('opens every image of a carousel, with buttons between them', async () => {
    renderEssay(carousel);
    const lightbox = await open('View full screen');
    expect(
      lightbox
        .getAllByRole('group')
        .map((slide) => slide.querySelector('img')?.src)
    ).toEqual([url('one'), url('two')]);
    expect(
      lightbox.getByRole('button', { name: 'Previous slide' })
    ).toBeInTheDocument();
    expect(
      lightbox.getByRole('button', { name: 'Next slide' })
    ).toBeInTheDocument();
  });

  it('closes with the button, Escape or a click beside the image', async () => {
    renderEssay(image);
    const name = 'View full screen: A map';

    let lightbox = await open(name);
    await userEvent.click(lightbox.getByRole('button', { name: 'Close' }));
    await expectClosed();
    expect(screen.getByRole('button', { name })).toHaveFocus();

    await open(name);
    await userEvent.keyboard('{Escape}');
    await expectClosed();
    await waitFor(() =>
      expect(screen.getByRole('button', { name })).toHaveFocus()
    );

    lightbox = await open(name);
    await userEvent.click(lightbox.getByRole('img'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await userEvent.click(lightbox.getByRole('group'));
    await expectClosed();
  });
});
