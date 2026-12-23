import { Injectable, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { UpsertWorkerProfileDto } from './dto/upsert-worker-profile.dto.js';

@Injectable()
export class WorkersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyProfile(userId: string) {
    const profile = await this.prisma.worker_profiles.findUnique({
      where: { user_id: BigInt(userId) },
    });
    if (!profile) return null;
    return this.serialize(profile);
  }

  async upsertMyProfile(userId: string, dto: UpsertWorkerProfileDto) {
    const uid = BigInt(userId);

    const roles = await this.prisma.user_roles.findMany({
      where: { user_id: uid },
      include: { roles: true },
    });
    const isWorker = roles.some((r) => r.roles.name_role === 'WORKER');
    if (!isWorker) {
      throw new ForbiddenException(
        'Solo los usuarios WORKER pueden tener perfil de trabajador',
      );
    }

    const profile = await this.prisma.worker_profiles.upsert({
      where: { user_id: uid },
      create: {
        user_id: uid,
        description: dto.description ?? null,
        experience_years: dto.experienceYears ?? 0,
        occupation: dto.occupation ?? null,
        specialty: dto.specialty ?? null,
        base_rate: dto.baseRate ?? null,
        base_rate_unit: dto.baseRateUnit ?? null,
        coverage_city: dto.coverageCity ?? null,
        coverage_radius_km: dto.coverageRadiusKm ?? null,
        coverage_notes: dto.coverageNotes ?? null,
        availability: dto.availability ?? 'AVAILABLE',
      },
      update: {
        description: dto.description ?? undefined,
        experience_years: dto.experienceYears ?? undefined,
        occupation: dto.occupation ?? undefined,
        specialty: dto.specialty ?? undefined,
        base_rate: dto.baseRate ?? undefined,
        base_rate_unit: dto.baseRateUnit ?? undefined,
        coverage_city: dto.coverageCity ?? undefined,
        coverage_radius_km: dto.coverageRadiusKm ?? undefined,
        coverage_notes: dto.coverageNotes ?? undefined,
        availability: dto.availability ?? undefined,
      },
    });

    return this.serialize(profile);
  }

  private serialize(p: {
    id: bigint;
    user_id: bigint;
    description: string | null;
    experience_years: number | null;
    occupation: string | null;
    specialty: string | null;
    base_rate: unknown;
    base_rate_unit: string | null;
    coverage_city: string | null;
    coverage_radius_km: number | null;
    coverage_notes: string | null;
    availability: string | null;
    average_rating: unknown;
    total_reviews: number | null;
    verified: boolean | null;
    created_at: Date | null;
    updated_at: Date | null;
  }) {
    return {
      id: p.id.toString(),
      userId: p.user_id.toString(),
      description: p.description,
      experienceYears: p.experience_years,
      occupation: p.occupation,
      specialty: p.specialty,
      baseRate: p.base_rate === null ? null : Number(p.base_rate),
      baseRateUnit: p.base_rate_unit,
      coverageCity: p.coverage_city,
      coverageRadiusKm: p.coverage_radius_km,
      coverageNotes: p.coverage_notes,
      availability: p.availability,
      averageRating: p.average_rating ? Number(p.average_rating) : 0,
      totalReviews: p.total_reviews ?? 0,
      verified: p.verified ?? false,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    };
  }
}
