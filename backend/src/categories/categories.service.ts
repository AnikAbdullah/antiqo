import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Not, Repository } from 'typeorm';
import { ProductStatus } from '../common/enums/product-status.enum';
import { slugify } from '../common/utils/slug';
import { Product } from '../products/entities/product.entity';
import { Category } from './entities/category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { coded } from '../common/errors/error-codes';

// Categories are two levels deep: top-level ones and their subcategories.
@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
    @InjectRepository(Product)
    private readonly products: Repository<Product>,
  ) {}

  async create(dto: CreateCategoryDto) {
    const name = dto.name.trim();
    let slug = dto.slug ?? slugify(name);
    if (/^\d+$/.test(slug)) {
      slug = `category-${slug}`;
    }
    if (!slug) {
      throw new BadRequestException(
        coded(
          'CATEGORY_SLUG_REQUIRED',
          'Give the category a slug; its name has no letters or digits to make one from.',
        ),
      );
    }
    await this.assertFree({ name, slug });
    const parentId = dto.parentId ?? null;
    if (parentId !== null) {
      await this.assertCanBeParent(parentId);
    }
    return this.categories.save(
      this.categories.create({ name, slug, parentId }),
    );
  }

  // The whole tree: top-level categories with their subcategories, and how
  // many products are on sale in each (subcategories included in the
  // parent's total).
  async findAll() {
    const [all, counts] = await Promise.all([
      this.categories.find({ order: { name: 'ASC' } }),
      this.products
        .createQueryBuilder('p')
        .select('p.categoryId', 'categoryId')
        .addSelect('COUNT(*)', 'count')
        .where('p.status = :active', { active: ProductStatus.ACTIVE })
        .groupBy('p.categoryId')
        .getRawMany<{ categoryId: number; count: string }>(),
    ]);
    const countOf = (id: number) =>
      Number(counts.find((c) => Number(c.categoryId) === id)?.count ?? 0);
    return all
      .filter((c) => c.parentId === null)
      .map((parent) => {
        const children = all
          .filter((c) => c.parentId === parent.id)
          .map((child) => ({ ...child, productCount: countOf(child.id) }));
        return {
          ...parent,
          productCount:
            countOf(parent.id) +
            children.reduce((sum, c) => sum + c.productCount, 0),
          children,
        };
      });
  }

  // By id or by slug, with its parent and subcategories.
  async findOne(key: string | number) {
    const id = typeof key === 'number' ? key : Number(key);
    const category = await this.categories.findOne({
      where: Number.isInteger(id) && id > 0 ? { id } : { slug: String(key) },
      relations: { parent: true, children: true },
      order: { children: { name: 'ASC' } },
    });
    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    return category;
  }

  async update(id: number, dto: UpdateCategoryDto) {
    const category = await this.categories.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    const name = dto.name?.trim();
    await this.assertFree({ name, slug: dto.slug }, id);
    if (name !== undefined) {
      category.name = name;
    }
    if (dto.slug !== undefined) {
      category.slug = dto.slug;
    }
    if (dto.parentId !== undefined && dto.parentId !== category.parentId) {
      if (dto.parentId !== null) {
        if (dto.parentId === id) {
          throw new BadRequestException(
            coded('CATEGORY_DEPTH', 'A category cannot be its own parent.'),
          );
        }
        await this.assertCanBeParent(dto.parentId);
        const children = await this.categories.count({
          where: { parentId: id },
        });
        if (children > 0) {
          throw new BadRequestException(
            coded(
              'CATEGORY_DEPTH',
              'This category has subcategories, so it cannot become one.',
            ),
          );
        }
      }
      category.parentId = dto.parentId;
    }
    // Keep the loaded relation from overriding parentId on save.
    return this.categories.save({ ...category, parent: undefined });
  }

  async remove(id: number) {
    const category = await this.categories.findOne({ where: { id } });
    if (!category) {
      throw new NotFoundException('Category not found.');
    }
    const [inUse, linked, children] = await Promise.all([
      this.products.count({ where: { categoryId: id, deletedAt: IsNull() } }),
      this.products.count({ where: { categoryId: id } }),
      this.categories.count({ where: { parentId: id } }),
    ]);
    if (inUse > 0) {
      throw new ConflictException(
        coded(
          'CATEGORY_IN_USE',
          `This category still has ${inUse} product(s). Move them to another category first.`,
        ),
      );
    }
    if (children > 0) {
      throw new ConflictException(
        coded(
          'CATEGORY_IN_USE',
          `This category still has ${children} subcategory(ies). Move or delete them first.`,
        ),
      );
    }
    // Deleted products keep their category for order history.
    if (linked > 0) {
      throw new ConflictException(
        coded(
          'CATEGORY_IN_USE',
          `This category is still linked to ${linked} deleted product(s) kept for order history, so it cannot be removed. Rename it instead.`,
        ),
      );
    }
    await this.categories.remove(category);
    return { deleted: true };
  }

  private async assertFree(
    { name, slug }: { name?: string; slug?: string },
    exceptId?: number,
  ) {
    const other = exceptId ? { id: Not(exceptId) } : {};
    if (
      name !== undefined &&
      (await this.categories.exists({ where: { name, ...other } }))
    ) {
      throw new ConflictException(
        coded(
          'CATEGORY_NAME_TAKEN',
          'A category with this name already exists.',
        ),
      );
    }
    if (
      slug !== undefined &&
      (await this.categories.exists({ where: { slug, ...other } }))
    ) {
      throw new ConflictException(
        coded(
          'CATEGORY_NAME_TAKEN',
          'A category with this slug already exists.',
        ),
      );
    }
  }

  private async assertCanBeParent(parentId: number) {
    const parent = await this.categories.findOne({ where: { id: parentId } });
    if (!parent) {
      throw new NotFoundException('Parent category not found.');
    }
    if (parent.parentId !== null) {
      throw new BadRequestException(
        coded(
          'CATEGORY_DEPTH',
          'Categories are two levels deep; the parent must be a top-level category.',
        ),
      );
    }
  }
}
