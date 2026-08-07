import { Role } from '../../shared/constant/strings';

export type UserRecord = {
  id: string;
  username: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

export type UserResponse = Omit<UserRecord, 'passwordHash'>;

export function toUserResponse(user: UserRecord): UserResponse {
  const { passwordHash: _passwordHash, ...rest } = user;
  void _passwordHash;
  return rest;
}
