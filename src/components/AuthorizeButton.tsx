import { Button, useToast } from '@apideck/components';
import React, { useEffect, useRef, useState } from 'react';

import { useTranslation } from 'react-i18next';
import { useSWRConfig } from 'swr';
import { Connection } from '../types/Connection';
import { OAuthPostMessage } from '../types/OAuthCsrf';
import { messageOriginForPopupUrl } from '../utils/authorizeUrl';
import { usesTokenEndpoint } from '../utils/canStartAuthorization';
import { getPopupFeatures } from '../utils/getPopupFeatures';
import { callConfirmEndpoint } from '../utils/oauthCsrf';
import { isMessageFromPopup } from '../utils/oauthMessage';
import { useAuthorizeUrlBuilder } from '../utils/useAuthorizeUrlBuilder';
import { useConnections } from '../utils/useConnections';
import { useSession } from '../utils/useSession';

interface Props {
  connection: Connection;
  autoStartAuthorization?: boolean;
}

const AuthorizeButton = ({ connection, autoStartAuthorization }: Props) => {
  const [isLoading, setIsLoading] = useState(false);
  const { connectionsUrl, headers } = useConnections();
  const { addToast } = useToast();
  const {
    session: { theme },
  } = useSession();
  const buildAuthorizeUrl = useAuthorizeUrlBuilder();
  const { mutate } = useSWRConfig();
  const { t } = useTranslation();

  const isAuthorizationEnabled =
    connection.integration_state !== 'needs_configuration' && !isLoading;

  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const handleChildWindowClose = () => {
    mutate(
      `${connectionsUrl}/${connection?.unified_api}/${connection?.service_id}`
    );
    setIsLoading(false);
  };

  const authorizeConnection = async () => {
    setIsLoading(true);
    if (usesTokenEndpoint(connection)) {
      try {
        const response: any = await fetch(
          `${connectionsUrl}/${connection.unified_api}/${connection.service_id}/token`,
          { method: 'POST', headers }
        );
        const data = await response.json();
        if (data.error) {
          addToast({
            title: t('Something went wrong'),
            description: data.message,
            type: 'error',
            autoClose: true,
          });
          return;
        }
        addToast({
          title: `Authorized ${connection.name}`,
          type: 'success',
          autoClose: true,
        });
        mutate(
          `${connectionsUrl}/${connection?.unified_api}/${connection?.service_id}`
        );
        mutate('/vault/connections');
      } catch (error) {
        addToast({
          title: t('Something went wrong'),
          description: t(
            'The integration could not be authorized. Please make sure your settings are correct and try again.'
          ),
          type: 'error',
          autoClose: true,
        });
      } finally {
        setIsLoading(false);
      }
    } else {
      const serviceId = connection.service_id;
      const unifiedApi = connection.unified_api;
      const popupUrl = buildAuthorizeUrl(connection.authorize_url);
      if (!popupUrl) {
        setIsLoading(false);
        return;
      }
      const acceptedOrigin = messageOriginForPopupUrl(popupUrl);

      let completed = false;
      let popup: Window | null = null;
      let timer: ReturnType<typeof setInterval> | undefined;
      let graceTimeout: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        completed = true;
        window.removeEventListener('message', handler);
        if (timer) clearInterval(timer);
        if (graceTimeout) clearTimeout(graceTimeout);
        cleanupRef.current = null;
        setIsLoading(false);
      };

      const handler = async (event: MessageEvent) => {
        if (!isMessageFromPopup(event, popup, acceptedOrigin)) return;
        const data = event.data as OAuthPostMessage | undefined;
        if (
          !data ||
          (data.type !== 'oauth_complete' && data.type !== 'oauth_error')
        ) {
          return;
        }
        if (data.serviceId !== serviceId) return;

        if (data.type === 'oauth_error') {
          addToast({
            title: t('Authorization failed'),
            description: data.errorDescription || data.error,
            type: 'error',
            autoClose: true,
          });
          cleanup();
          return;
        }

        try {
          await callConfirmEndpoint({
            unifiedApi,
            serviceId,
            confirmToken: data.confirmToken,
            connectionsUrl: connectionsUrl ?? '',
            headers,
          });
        } catch (error) {
          // eslint-disable-next-line no-console
          console.warn('[oauthCsrf] confirm failed', error);
          addToast({
            title: t('Could not confirm authorization'),
            description: (error as Error)?.message,
            type: 'error',
            autoClose: true,
          });
          cleanup();
          return;
        }

        mutate(`${connectionsUrl}/${unifiedApi}/${serviceId}`);
        mutate('/vault/connections');
        cleanup();
      };

      window.addEventListener('message', handler);
      cleanupRef.current = cleanup;

      popup = window.open(popupUrl, '_blank', getPopupFeatures());

      // A popup blocker (common when authorization is auto-started without a
      // user gesture) makes window.open return null. Reset state so the button
      // is clickable again — a manual click IS a user gesture and opens the
      // popup, so no "allow pop-ups" prompt is needed.
      if (!popup) {
        cleanup();
        return;
      }

      timer = setInterval(() => {
        if (popup?.closed) {
          if (timer) clearInterval(timer);
          timer = undefined;
          graceTimeout = setTimeout(() => {
            if (!completed) {
              handleChildWindowClose();
              cleanup();
            }
          }, 1000);
        }
      }, 500);
    }
  };

  // Only try on mount. A blocked popup resets loading immediately.
  const initialAuthorization = useRef(
    autoStartAuthorization && isAuthorizationEnabled
      ? authorizeConnection
      : null
  );
  useEffect(() => {
    const start = initialAuthorization.current;
    initialAuthorization.current = null;
    start?.();
  }, []);

  if (connection?.service_id === 'google-drive') {
    return (
      <button
        onClick={authorizeConnection}
        disabled={
          connection.integration_state === 'needs_configuration' || isLoading
        }
        className={`h-[58px] ${isLoading ? 'animate-pulse' : ''}`}
      >
        <img
          src="https://vault.apideck.com/img/google-button.png"
          className="h-full"
          alt="Sign in with Google"
        />
      </button>
    );
  }

  if (connection?.service_id === 'quickbooks') {
    return (
      <button
        onClick={authorizeConnection}
        disabled={
          connection.integration_state === 'needs_configuration' || isLoading
        }
        className={`h-[40px] ${isLoading ? 'animate-pulse' : ''}`}
      >
        <img
          src="https://vault.apideck.com/img/quickbooks-button.png"
          className="h-full"
          alt="Connect to QuickBooks"
        />
      </button>
    );
  }

  return (
    <Button
      text={t('Authorize')}
      isLoading={isLoading}
      disabled={!isAuthorizationEnabled}
      size="large"
      className="w-full !truncate"
      onClick={authorizeConnection}
      style={
        theme?.primary_color ? { backgroundColor: theme.primary_color } : {}
      }
    />
  );
};

export default AuthorizeButton;
