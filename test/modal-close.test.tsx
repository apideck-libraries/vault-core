import '@testing-library/jest-dom/extend-expect';
import 'jest-location-mock';
import 'whatwg-fetch';

import * as React from 'react';

import { fetchMock, setupIntersectionObserverMock } from './mock';
import { fireEvent, render, waitFor } from '@testing-library/react';

import { NO_ADDED_CONNECTIONS_RESPONSE } from './responses/no-added-connections';
import { Vault } from '../src/components/Vault';
import Modal from '../src/components/Modal';
import { Dialog } from '@headlessui/react';
import { act } from 'react-dom/test-utils';

describe('Vault - Modal close affordances', () => {
  beforeEach(() => jest.spyOn(window, 'fetch'));
  beforeEach(() => fetchMock(NO_ADDED_CONNECTIONS_RESPONSE));
  beforeEach(() => setupIntersectionObserverMock());

  it('keeps a dismissed modal closed until open changes and uses the latest callback', async () => {
    const first = jest.fn();
    const latest = jest.fn();
    const view = render(<Vault token="token123" open onClose={first} />);
    view.rerender(<Vault token="token123" open onClose={latest} />);
    fireEvent.click(await view.findByTestId('modal-close'));
    view.rerender(<Vault token="token123" open onClose={jest.fn()} />);
    expect(view.queryByTestId('modal-close')).toBeNull();
    expect(first).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledTimes(1);
    view.rerender(<Vault token="token123" open={false} onClose={latest} />);
    view.rerender(<Vault token="token123" open onClose={latest} />);
    expect(await view.findByTestId('modal-close')).toBeInTheDocument();
    view.rerender(<Vault token="token123" open={false} onClose={latest} />);
    expect(latest).toHaveBeenCalledTimes(2);
  });

  it('renders a persistent backdrop close button', async () => {
    let screen: any;
    await act(async () => {
      screen = render(<Vault token="token123" open />);
    });

    expect(screen.getByTestId('modal-close')).toBeInTheDocument();
  });

  it('calls onClose when the backdrop close button is clicked', async () => {
    const onClose = jest.fn();
    let screen: any;
    await act(async () => {
      screen = render(<Vault token="token123" open onClose={onClose} />);
    });

    await act(async () => {
      fireEvent.click(screen.getByTestId('modal-close'));
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('closes on Escape without first focusing the modal', async () => {
    const onClose = jest.fn();
    await act(async () => {
      render(<Vault token="token123" open onClose={onClose} />);
    });

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('on Escape closes only the nested dialog, not the whole vault', async () => {
    const onCloseVault = jest.fn();
    const onCloseNested = jest.fn();

    // A real nested Headless dialog (like the delete confirmation or the
    // field-mapping WayFinder) open on top of the vault modal.
    await act(async () => {
      render(
        <Modal isOpen onClose={onCloseVault}>
          <Dialog open onClose={onCloseNested}>
            <Dialog.Panel>
              <button type="button">Close nested dialog</button>
            </Dialog.Panel>
          </Dialog>
        </Modal>
      );
    });

    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });

    expect(onCloseNested).toHaveBeenCalledTimes(1);
    expect(onCloseVault).not.toHaveBeenCalled();
  });
});
