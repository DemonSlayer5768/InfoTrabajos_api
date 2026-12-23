import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { CreateAddressDto } from './dto/create-address.dto.js';
import type { UpdateMeDto } from './dto/update-me.dto.js';
import type { UpdatePreferencesDto } from './dto/update-preferences.dto.js';

type UserRoleRow = {
  id: bigint;
  name: string;
  role_id: number;
  name_role: string | null;
};

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMe(userId: string) {
    const user = await this.prisma.users.findUnique({
      where: { id: BigInt(userId) },
      include: {
        worker_profiles: true,
        client_profiles: true,
        user_preferences: true,
        addresses: { orderBy: { id: 'asc' } },
        worker_portfolio_images: { orderBy: { position: 'asc' } },
      },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');

    const roleRows = await this.prisma.$queryRaw<UserRoleRow[]>`
      SELECT u.id, u.name, ur.role_id, r.name_role
      FROM users AS u
      INNER JOIN user_roles AS ur ON u.id = ur.user_id
      LEFT JOIN roles AS r ON r.id = ur.role_id
      WHERE u.id = ${user.id}
    `;
    const roleAssignments = roleRows.map((row) => ({
      userId: row.id.toString(),
      userName: row.name,
      roleId: Number(row.role_id),
      roleName: row.name_role,
    }));

    return {
      id: user.id.toString(),
      name: user.name,
      lastName: user.last_name,
      email: user.email,
      phone: user.phone,
      birthday: user.birth_date?.toISOString().slice(0, 10) ?? null,
      bio: user.bio,
      profileImage: user.profile_image,
      status: user.status,
      emailVerifiedAt: user.email_verified_at,
      roleAssignments,
      roles: roleAssignments.flatMap((assignment) =>
        assignment.roleName ? [assignment.roleName] : [],
      ),
      hasWorkerProfile: !!user.worker_profiles,
      hasClientProfile: !!user.client_profiles,
      createdAt: user.created_at,
      preferences: {
        emailNotifications:
          user.user_preferences?.email_notifications ??
          user.email_notifications,
        platformNotifications:
          user.user_preferences?.platform_notifications ??
          user.platform_notifications,
        searchableProfile:
          user.user_preferences?.searchable_profile ?? user.searchable_profile,
        theme: user.user_preferences?.theme ?? null,
      },
      addresses: user.addresses.map((address) => ({
        id: address.id.toString(),
        alias: address.alias,
        street: address.street,
        exteriorNumber: address.exterior_number,
        interiorNumber: address.interior_number,
        neighborhood: address.neighborhood,
        city: address.city,
        state: address.state,
        postalCode: address.postal_code,
        country: address.country,
        isDefault: address.is_default ?? false,
      })),
      workerProfile: user.worker_profiles
        ? {
            id: user.worker_profiles.id.toString(),
            description: user.worker_profiles.description,
            experienceYears: user.worker_profiles.experience_years ?? 0,
            occupation: user.worker_profiles.occupation,
            specialty: user.worker_profiles.specialty,
            baseRate:
              user.worker_profiles.base_rate === null
                ? null
                : Number(user.worker_profiles.base_rate),
            baseRateUnit: user.worker_profiles.base_rate_unit,
            coverageCity: user.worker_profiles.coverage_city,
            coverageRadiusKm: user.worker_profiles.coverage_radius_km,
            coverageNotes: user.worker_profiles.coverage_notes,
            availability: user.worker_profiles.availability,
            averageRating:
              user.worker_profiles.average_rating === null
                ? 0
                : Number(user.worker_profiles.average_rating),
            totalReviews: user.worker_profiles.total_reviews ?? 0,
            verified: user.worker_profiles.verified ?? false,
          }
        : null,
      portfolio: user.worker_portfolio_images.map((image) => ({
        id: image.id.toString(),
        imageUrl: image.image_url,
        caption: image.caption,
        position: image.position ?? 0,
      })),
    };
  }

  async updateMe(userId: string, dto: UpdateMeDto) {
    try {
      await this.prisma.users.update({
        where: { id: BigInt(userId) },
        data: {
          name: dto.name,
          last_name: dto.lastName,
          phone: dto.phone === undefined ? undefined : dto.phone || null,
          birth_date:
            dto.birthday === undefined
              ? undefined
              : dto.birthday
                ? new Date(`${dto.birthday}T00:00:00.000Z`)
                : null,
          bio: dto.bio === undefined ? undefined : dto.bio || null,
        },
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'P2025') {
        throw new NotFoundException('Usuario no encontrado');
      }
      throw error;
    }

    return this.getMe(userId);
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const userIdBigInt = BigInt(userId);
    const [user, current] = await Promise.all([
      this.prisma.users.findUnique({
        where: { id: userIdBigInt },
        select: {
          email_notifications: true,
          platform_notifications: true,
          searchable_profile: true,
        },
      }),
      this.prisma.user_preferences.findUnique({
        where: { user_id: userIdBigInt },
      }),
    ]);
    if (!user) throw new NotFoundException('Usuario no encontrado');

    const emailNotifications =
      dto.emailNotifications ??
      current?.email_notifications ??
      user.email_notifications;
    const platformNotifications =
      dto.platformNotifications ??
      current?.platform_notifications ??
      user.platform_notifications;
    const searchableProfile =
      dto.searchableProfile ??
      current?.searchable_profile ??
      user.searchable_profile;

    await this.prisma.$transaction([
      this.prisma.user_preferences.upsert({
        where: { user_id: userIdBigInt },
        create: {
          user_id: userIdBigInt,
          email_notifications: emailNotifications,
          platform_notifications: platformNotifications,
          searchable_profile: searchableProfile,
          theme: dto.theme ?? null,
        },
        update: {
          email_notifications: emailNotifications,
          platform_notifications: platformNotifications,
          searchable_profile: searchableProfile,
          theme: dto.theme ?? current?.theme,
        },
      }),
      this.prisma.users.update({
        where: { id: userIdBigInt },
        data: {
          email_notifications: emailNotifications,
          platform_notifications: platformNotifications,
          searchable_profile: searchableProfile,
        },
      }),
    ]);

    return this.getMe(userId);
  }

  async createAddress(userId: string, dto: CreateAddressDto) {
    const address = await this.prisma.addresses.create({
      data: {
        user_id: BigInt(userId),
        alias: dto.alias ?? null,
        street: dto.street,
        exterior_number: dto.exteriorNumber ?? null,
        interior_number: dto.interiorNumber ?? null,
        neighborhood: dto.neighborhood ?? null,
        city: dto.city,
        state: dto.state,
        postal_code: dto.postalCode ?? null,
        country: dto.country ?? 'México',
      },
    });

    return {
      id: address.id.toString(),
      alias: address.alias,
      street: address.street,
      exteriorNumber: address.exterior_number,
      interiorNumber: address.interior_number,
      neighborhood: address.neighborhood,
      city: address.city,
      state: address.state,
      postalCode: address.postal_code,
      country: address.country,
      isDefault: address.is_default ?? false,
    };
  }

  async deleteAddress(userId: string, addressId: string) {
    if (!/^[1-9]\d*$/.test(addressId)) {
      throw new BadRequestException('La dirección no es válida');
    }

    const deleted = await this.prisma.addresses.deleteMany({
      where: {
        id: BigInt(addressId),
        user_id: BigInt(userId),
      },
    });
    if (deleted.count === 0) {
      throw new NotFoundException('Dirección no encontrada');
    }

    return { success: true };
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
