import * as React from 'react';
import { Vault } from '@apideck/react-vault';
import type { ConnectionViewType } from '@apideck/react-vault/dist/types/ConnectionViewType';
declare const initialView: ConnectionViewType;
const ref = React.createRef<HTMLElement>();
export const view = (
  <Vault
    token="example"
    ref={ref}
    initialView={initialView}
    trigger={<button>Open</button>}
    onConnectionChange={(connection) => connection.service_id}
  />
);
// @ts-expect-error A session token is required.
export const invalid = <Vault />;
