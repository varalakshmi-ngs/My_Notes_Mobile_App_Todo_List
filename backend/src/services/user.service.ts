import { toSafeUserDto, type SafeUserDto } from '../models/User.model.js';
import type { UserRepository } from '../repositories/user.repository.js';
import { ApiError } from '../utils/ApiError.js';

export interface UserServiceDependencies {
  userRepository: UserRepository;
}

/**
 * Owns user profile retrieval and account-state lifecycle checks (Appendix A2).
 * Profile mutations remain out of v1 scope (read-only profile contract).
 */
export class UserService {
  private readonly users: UserRepository;

  constructor(deps: UserServiceDependencies) {
    this.users = deps.userRepository;
  }

  async getCurrentProfile(userId: string): Promise<SafeUserDto> {
    const user = await this.users.findById(userId);
    if (user === null) {
      throw new ApiError(401, 'Invalid or expired access token', 'INVALID_ACCESS_TOKEN');
    }

    if (user.status !== 'active') {
      throw new ApiError(403, 'Account is not active', 'ACCOUNT_INACTIVE');
    }

    return toSafeUserDto(user);
  }
}
