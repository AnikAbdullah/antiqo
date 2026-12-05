import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { UserRole } from '../common/enums/user-role.enum';
import { CategoriesService } from './categories.service';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';
import { ApiData } from '../common/serialization/api-response.decorators';
import {
  CategoryDetailResponse,
  CategoryResponse,
  CategoryTreeResponse,
} from './dto/category-responses.dto';
import { DeletedResponse } from '../common/dto/common-responses.dto';

@ApiTags('Categories')
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Public()
  @ApiData([CategoryTreeResponse])
  @Get()
  findAll() {
    return this.categoriesService.findAll();
  }

  // By id or slug: /categories/3 or /categories/lighting
  @Public()
  @ApiData(CategoryDetailResponse)
  @Get(':key')
  findOne(@Param('key') key: string) {
    return this.categoriesService.findOne(key);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(CategoryResponse)
  @Post()
  create(@Body() dto: CreateCategoryDto) {
    return this.categoriesService.create(dto);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(CategoryResponse)
  @Patch(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.categoriesService.update(id, dto);
  }

  @Roles(UserRole.ADMIN)
  @ApiData(DeletedResponse)
  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.categoriesService.remove(id);
  }
}
