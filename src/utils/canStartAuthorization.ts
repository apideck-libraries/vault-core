import { Connection, OAuthGrantType } from '../types/Connection';

// Grants that authorize through the token endpoint. Every other grant, also a
// missing one, authorizes through the popup.
const TOKEN_ENDPOINT_GRANTS: OAuthGrantType[] = [
  'client_credentials',
  'password',
];

export const usesTokenEndpoint = (
  grant?: OAuthGrantType | Pick<Connection, 'oauth_grant_type'> | null
): boolean => {
  const grantType = typeof grant === 'string' ? grant : grant?.oauth_grant_type;
  return !!grantType && TOKEN_ENDPOINT_GRANTS.includes(grantType);
};

// True when a click on Authorize or Re-authorize can start an authorization:
// the connection uses the token endpoint, or it has an authorize_url.
export const canStartAuthorization = (
  connection?: Connection | null
): boolean => {
  if (!connection) return false;
  if (usesTokenEndpoint(connection)) return true;
  return (
    typeof connection.authorize_url === 'string' &&
    connection.authorize_url !== ''
  );
};
