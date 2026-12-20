import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.users.findUnique({
      where: { id: BigInt(userId) },
      include: {
        user_roles: { include: { roles: true } },
        worker_profiles: true,
        client_profiles: true,
      },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    return {
      id: user.id.toString(),
      name: user.name,
      lastName: user.last_name,
      email: user.email,
      phone: user.phone,
      profileImage: user.profile_image,
      status: user.status,
      emailVerifiedAt: user.email_verified_at,
      roles: user.user_roles.map((ur) => ur.roles.name_role),
      hasWorkerProfile: !!user.worker_profiles,
      hasClientProfile: !!user.client_profiles,
      createdAt: user.created_at,
    };
  }

  async addRole(userId: string, roleName: 'CLIENT' | 'WORKER') {
    const role = await this.prisma.roles.findUnique({
      where: { name_role: roleName },
    });
    if (!role) throw new NotFoundException('Rol no encontrado');

    await this.prisma.user_roles.createMany({
      data: [{ user_id: BigInt(userId), role_id: role.id }],
      skipDuplicates: true,
    });

    return this.getMe(userId);
  }
}
