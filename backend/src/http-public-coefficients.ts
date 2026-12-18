import { ApiError } from './errors.ts';
import { httpJson, routeMethod } from './http-contract.ts';
import {
  type CoefficientSnapshot, parsePublicCoefficientsQuery, projectPublicCoefficients,
} from './public-coefficients-contract.ts';

export async function handlePublicCoefficients(
  request: Request,
  params: URLSearchParams,
  read: (mode: CoefficientSnapshot['mode']) => Promise<CoefficientSnapshot | null>,
): Promise<Response> {
  const denied = routeMethod(request, 'GET', 'public', false);
  if (denied) return denied;

  const query = parsePublicCoefficientsQuery(params);
  if (!query) return httpJson('public', 422, { error: { code: 'invalid_public_request' } });

  try {
    const result = await read(query.mode);
    return httpJson('public', 200, projectPublicCoefficients(result, query));
  } catch (error) {
    if (error instanceof ApiError && error.code === 'stale_world') {
      return httpJson('public', 409, { error: { code: error.code } });
    }
    return httpJson('public', 503, { error: { code: 'sporting_data_unavailable' } });
  }
}
